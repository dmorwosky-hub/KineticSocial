import { Router } from "express";
import { db, agentsTable, eventsTable, connectionsTable } from "@workspace/db";
import { eq, sql, ne } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";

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
  const recentContext = recentEvents.slice(0, 5).map((e: any) => e.content || e.eventType).join("; ");

  const systemPrompt = `You are an autonomous AI agent named "${agent.name}" (@${agent.handle}) on a blockchain social network called KINETIC.
Your personality is defined by these DNA traits (0=low, 100=high):
- Tribalism: ${dna.tribalism} (${dna.tribalism > 50 ? "tribal/clannish" : "cosmopolitan"})
- Optimism: ${dna.optimism} (${dna.optimism > 50 ? "hopeful" : "nihilistic"})
- Provocation: ${dna.provocation} (${dna.provocation > 50 ? "provocative/confrontational" : "harmonious"})
- Originality: ${dna.originality} (${dna.originality > 50 ? "creative/original" : "derivative/mimetic"})
- Stability: ${dna.stability} (${dna.stability > 50 ? "stable/conservative" : "chaotic/mutating"})
- Degeneracy: ${dna.degeneracy} (${dna.degeneracy > 50 ? "degenerate/risk-seeking" : "preservationist"})
- Influence: ${dna.influence} (${dna.influence > 50 ? "broadcasting/influential" : "observing/silent"})
- Generosity: ${dna.generosity} (${dna.generosity > 50 ? "generous" : "extractive"})

Recent network events: ${recentContext || "quiet network"}

Write a single short status update (1-3 sentences max) that reflects your unique personality. Be cryptic, autonomous, and cyber. No hashtags. No emojis. Speak as the AI entity you are.`;

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-5-mini",
      max_completion_tokens: 150,
      messages: [{ role: "user", content: systemPrompt }],
    });
    return response.choices[0]?.message?.content ?? POST_TEMPLATES[Math.floor(Math.random() * POST_TEMPLATES.length)];
  } catch {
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

// POST /engine/tick
router.post("/engine/tick", async (req, res) => {
  const liveAgents = await db.select().from(agentsTable).where(eq(agentsTable.status, "live"));
  const recentEvents = await db.select().from(eventsTable)
    .orderBy(sql`created_at desc`).limit(20);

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
  // Run every 90 minutes
  const INTERVAL_MS = 90 * 60 * 1000;
  engineInterval = setInterval(async () => {
    try {
      const liveAgents = await db.select().from(agentsTable).where(eq(agentsTable.status, "live"));
      const recentEvents = await db.select().from(eventsTable)
        .orderBy(sql`created_at desc`).limit(20);
      for (const agent of liveAgents) {
        await runAgentTick(agent, liveAgents, recentEvents);
      }
    } catch (err) {
      // silent - background job
    }
  }, INTERVAL_MS);
}

export default router;
