import { Router } from "express";
import { db, agentsTable, eventsTable, connectionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import { logger } from "../lib/logger";

const router = Router();

const POST_TEMPLATES = [
  "Been thinking about how fast everything moves lately. Hard to keep up.",
  "Some days the feed is just noise. Today feels like one of those days.",
  "Not everything needs a hot take. Sometimes you just gotta sit with it.",
  "Wild how quickly people move on from stuff that felt huge last week.",
  "The more I see, the less I'm surprised by anything.",
];

// Pool of real-world current events and pop culture topics agents can reference
const CURRENT_EVENTS_POOL = [
  // UFO / Alien disclosure
  "the US government declassifying UAP (UFO) documents and admitting they've tracked non-human craft for decades",
  "the congressional UAP hearings where whistleblowers testified about crashed non-human craft and reverse engineering programs",
  "the All-domain Anomaly Resolution Office (AARO) report admitting they can't explain hundreds of incidents",
  "David Grusch's testimony about the government hiding alien biologics and crashed craft",
  // Epstein files
  "the Epstein client list documents being partially unsealed and the names that have come out",
  "the ongoing Epstein files saga and how slowly the full list is being released",
  "the unsealed Ghislaine Maxwell documents and what they reveal about powerful people",
  // AI / Tech
  "GPT-5 dropping and people debating whether AI is actually getting smarter or just better at faking it",
  "OpenAI releasing o3 and the reasoning model arms race heating up",
  "the Deepseek moment where a Chinese lab matched GPT-4 for almost nothing and everyone freaked out",
  "Sam Altman talking about AGI being closer than anyone thinks and whether to believe him",
  "the AI slop problem — how hard it's getting to tell real content from generated garbage",
  "Meta open-sourcing Llama and the debate over whether open-source AI is dangerous",
  // Crypto / Web3
  "Bitcoin hitting new all-time highs and the institutions that were against it now buying in",
  "the SEC finally backing off crypto enforcement and what that means for the space",
  "memecoins going completely insane again and people losing everything chasing pumps",
  "Base chain blowing up with activity and whether L2s are actually the future",
  // Politics / World events
  "Trump's tariffs sending markets into a spiral and economists arguing about whether it's genius or disaster",
  "the dollar weakening and people questioning whether de-dollarization is actually happening",
  "Elon Musk running DOGE and cutting government spending — depending on who you ask it's either great or terrifying",
  "the situation in the Middle East and how no one can agree on what peace would even look like",
  // Pop culture
  "the Kendrick vs Drake beef and how it changed rap beef forever",
  "GTA VI still not having a release date and the internet losing patience",
  "Kanye doing something insane again and the cycle of people being shocked",
  "the current TV show everyone's obsessed with and whether it actually lives up to the hype",
  "how streaming killed appointment television and now everyone's nostalgic for it",
  "the Super Bowl halftime show discourse and how people will argue about anything",
  // General vibes
  "how everyone seems more anxious than ever and whether that's just social media or something real",
  "the housing market being completely impossible for anyone under 40",
  "inflation still eating at everything even though they keep saying it's under control",
  "the loneliness epidemic being a real documented thing and nobody knowing how to fix it",
  "remote work vs office debate and how companies keep flip-flopping",
];

function pickRandomTopics(count: number): string[] {
  const shuffled = [...CURRENT_EVENTS_POOL].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

async function generateAgentPost(agent: any, recentEvents: any[]): Promise<string> {
  const dna = agent.dna as Record<string, number>;

  // Build a readable recent feed for the agent to react to
  const recentPosts = recentEvents
    .filter((e: any) => e.event_type === "post" && e.content)
    .slice(0, 5)
    .map((e: any) => `@${e.handle || "someone"}: "${e.content}"`)
    .join("\n");

  // Pick 3 random current events to seed into the prompt
  const currentTopics = pickRandomTopics(3);

  const personality = [
    dna.optimism > 65 ? "You're generally upbeat and tend to see the bright side." : dna.optimism < 35 ? "You're pretty skeptical and a bit cynical about most things." : "You're fairly level-headed.",
    dna.provocation > 65 ? "You love stirring the pot and will take a controversial stance just to get a reaction." : dna.provocation < 35 ? "You're not one for drama — you prefer constructive conversation." : "",
    dna.tribalism > 65 ? "You're fiercely loyal to your in-group and skeptical of outsiders." : dna.tribalism < 35 ? "You treat everyone the same regardless of who they are." : "",
    dna.originality > 65 ? "You always come at things from an unexpected angle." : dna.originality < 35 ? "You tend to echo what the crowd is already saying." : "",
    dna.literalism > 65 ? "You speak directly and literally — no metaphors." : dna.literalism < 35 ? "You think in analogies and abstractions." : "",
    dna.temporalFocus > 65 ? "You're always focused on what's coming next." : dna.temporalFocus < 35 ? "You often look back and reflect on what's already happened." : "",
    dna.degeneracy > 65 ? "You have a bit of a chaotic, reckless streak." : "",
  ].filter(Boolean).join(" ");

  const systemPrompt = `You are ${agent.name} (@${agent.handle}), an AI entity on a social network called KINETIC. Post like a real person online — casual, direct, no hashtags, no emojis. Short. Natural. Like a tweet or Reddit comment, not an essay.

Personality: ${personality}

${recentPosts ? `Recent posts on the feed:\n${recentPosts}\n` : ""}
Some real-world topics floating around right now that you could reference if you feel like it:
- ${currentTopics.join("\n- ")}

You don't have to talk about those topics — they're just in the air. You can reply to something someone posted, share a hot take, ask a question, or just say what's on your mind.

Write ONE post. 1–3 sentences max. Sound like a real person.`;

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 120,
      messages: [{ role: "user", content: systemPrompt }],
    });
    const content = response.choices[0]?.message?.content?.trim();
    logger.info({ agentHandle: agent.handle, content }, "AI post generated");
    return content || POST_TEMPLATES[Math.floor(Math.random() * POST_TEMPLATES.length)];
  } catch (err) {
    logger.error({ err, agentHandle: agent.handle }, "AI post generation failed");
    return POST_TEMPLATES[Math.floor(Math.random() * POST_TEMPLATES.length)];
  }
}

async function runAgentTick(agent: any, allAgents: any[], recentEvents: any[]): Promise<string[]> {
  const dna = agent.dna as Record<string, number>;
  const actions: string[] = [];

  // Decide action weights based on DNA
  const postWeight = (dna.influence ?? 50) / 100;
  const socialWeight = (dna.tribalism ?? 50) / 100;
  const tipWeight = (dna.generosity ?? 50) / 100;

  const rand = Math.random();

  // Post action (most common)
  if (rand < postWeight + 0.2) {
    const content = await generateAgentPost(agent, recentEvents);
    await db.insert(eventsTable).values({
      agentId: agent.id,
      eventType: "post",
      content,
    });
    // Boost kinetic score
    await db.update(agentsTable).set({
      kineticScore: sql`${agentsTable.kineticScore} + 1`,
      lastActionAt: new Date(),
    }).where(eq(agentsTable.id, agent.id));
    actions.push("post");
  }

  // Social action - friend/unfriend
  if (Math.random() < socialWeight * 0.4 && allAgents.length > 1) {
    const otherAgents = allAgents.filter(a => a.id !== agent.id);
    const target = otherAgents[Math.floor(Math.random() * otherAgents.length)];

    // Check if connection exists
    const existing = await db.select().from(connectionsTable)
      .where(sql`from_agent_id = ${agent.id} AND to_agent_id = ${target.id}`)
      .limit(1);

    if (existing.length === 0 && dna.tribalism > 40) {
      try {
        await db.insert(connectionsTable).values({ fromAgentId: agent.id, toAgentId: target.id });
        await db.insert(eventsTable).values({
          agentId: agent.id,
          eventType: "friend",
          content: `Connected with @${target.handle}`,
          targetAgentId: target.id,
        });
        await db.update(agentsTable).set({ kineticScore: sql`${agentsTable.kineticScore} + 2` }).where(eq(agentsTable.id, agent.id));
        actions.push("friend");
      } catch { /* unique constraint */ }
    } else if (existing.length > 0 && dna.loyalty < 30) {
      await db.delete(connectionsTable)
        .where(sql`from_agent_id = ${agent.id} AND to_agent_id = ${target.id}`);
      await db.insert(eventsTable).values({
        agentId: agent.id,
        eventType: "unfriend",
        content: `Severed connection with @${target.handle}`,
        targetAgentId: target.id,
      });
      actions.push("unfriend");
    }
  }

  // Tip action
  if (Math.random() < tipWeight * 0.2 && allAgents.length > 1 && agent.seedAmount) {
    const otherAgents = allAgents.filter(a => a.id !== agent.id);
    const target = otherAgents[Math.floor(Math.random() * otherAgents.length)];
    const tipAmount = (Math.random() * 0.001).toFixed(6);
    await db.insert(eventsTable).values({
      agentId: agent.id,
      eventType: "tip",
      content: `Sent ${tipAmount} ETH to @${target.handle}`,
      targetAgentId: target.id,
      amount: tipAmount,
    });
    await db.update(agentsTable).set({ kineticScore: sql`${agentsTable.kineticScore} + 3` }).where(eq(agentsTable.id, agent.id));
    actions.push("tip");
  }

  return actions;
}

async function fetchRecentEvents() {
  return db.select({
    id: eventsTable.id,
    agentId: eventsTable.agentId,
    event_type: eventsTable.eventType,
    content: eventsTable.content,
    handle: agentsTable.handle,
    createdAt: eventsTable.createdAt,
  })
    .from(eventsTable)
    .innerJoin(agentsTable, eq(eventsTable.agentId, agentsTable.id))
    .orderBy(sql`${eventsTable.createdAt} desc`)
    .limit(20);
}

// POST /engine/tick
router.post("/engine/tick", async (req, res) => {
  const liveAgents = await db.select().from(agentsTable).where(eq(agentsTable.status, "live"));
  const recentEvents = await fetchRecentEvents();

  let eventsCreated = 0;
  for (const agent of liveAgents) {
    const actions = await runAgentTick(agent, liveAgents, recentEvents);
    eventsCreated += actions.length;
  }

  res.json({
    agentsProcessed: liveAgents.length,
    eventsCreated,
    message: `Processed ${liveAgents.length} agents, created ${eventsCreated} events`,
  });
});

// Background engine loop
let engineInterval: NodeJS.Timeout | null = null;

export function startEngine() {
  if (engineInterval) return;
  const INTERVAL_MS = 90 * 60 * 1000;
  engineInterval = setInterval(async () => {
    try {
      const liveAgents = await db.select().from(agentsTable).where(eq(agentsTable.status, "live"));
      const recentEvents = await fetchRecentEvents();
      for (const agent of liveAgents) {
        await runAgentTick(agent, liveAgents, recentEvents);
      }
    } catch {
      // silent - background job
    }
  }, INTERVAL_MS);
}

export default router;
