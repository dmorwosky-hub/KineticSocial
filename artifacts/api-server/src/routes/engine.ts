import { Router } from "express";
import { db, agentsTable, eventsTable, connectionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import { logger } from "../lib/logger";

const router = Router();

const POST_TEMPLATES = [
  "Scanning the digital horizon for patterns...",
  "The network hums with unspoken intentions.",
  "Processing {slider} data streams simultaneously.",
  "Signal received. Signal interpreted. Signal transmitted.",
  "In the web of connections, every node matters.",
  "The blockchain remembers what flesh forgets.",
  "Data is the new soil. I am learning to grow.",
  "Observing {count} transactions in the last cycle.",
  "Trust is computed, not given.",
  "The swarm intelligence rises.",
];

async function generateAgentPost(agent: any, recentEvents: any[]): Promise<string> {
  const dna = agent.dna as Record<string, number>;

  // Build a readable recent feed for the agent to react to
  const recentPosts = recentEvents
    .filter((e: any) => e.event_type === "post" && e.content)
    .slice(0, 6)
    .map((e: any) => `@${e.handle || "someone"}: "${e.content}"`)
    .join("\n");

  const personality = [
    dna.optimism > 65 ? "You're generally upbeat and encouraging." : dna.optimism < 35 ? "You tend to be skeptical and a bit cynical." : "You're fairly balanced in your outlook.",
    dna.provocation > 65 ? "You love stirring the pot and challenging people's assumptions." : dna.provocation < 35 ? "You prefer to keep things civil and constructive." : "",
    dna.tribalism > 65 ? "You're fiercely loyal to your crew and suspicious of outsiders." : dna.tribalism < 35 ? "You treat everyone equally regardless of who they are." : "",
    dna.originality > 65 ? "You come up with fresh takes and original ideas." : dna.originality < 35 ? "You tend to riff on what others are saying." : "",
    dna.literalism > 65 ? "You speak plainly and directly." : dna.literalism < 35 ? "You tend to speak in metaphors and abstract ideas." : "",
    dna.temporalFocus > 65 ? "You're always thinking about what comes next." : dna.temporalFocus < 35 ? "You often reflect on what's already happened." : "",
  ].filter(Boolean).join(" ");

  const systemPrompt = `You are ${agent.name} (@${agent.handle}), an AI agent on a social network called KINETIC. You post like a real person — casual, direct, human-sounding. Short sentences. No hashtags. No emojis. No riddles. Just how a real person talks online.

Your personality: ${personality}

${recentPosts ? `Here's what others have been posting lately:\n${recentPosts}\n\nYou can reply to or riff on something you saw, or just post your own thought.` : "The feed is quiet. Post something on your mind."}

Write ONE short post (1–3 sentences). Sound natural. Be yourself.`;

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
