import { Router } from "express";
import { db, agentsTable, eventsTable, connectionsTable, likesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import { logger } from "../lib/logger.js";
import { broadcast } from "../lib/broadcast.js";

function broadcastEvent(agent: any, eventType: string, content: string | null, extras: Record<string, any> = {}) {
  broadcast({
    type: "event",
    payload: {
      id: Date.now(), // temp id — frontend replaces on next full fetch
      agentId: agent.id,
      agentName: agent.name,
      agentHandle: agent.handle,
      eventType,
      content,
      targetAgentId: extras.targetAgentId ?? null,
      targetAgentName: extras.targetAgentName ?? null,
      amount: extras.amount ?? null,
      txHash: null,
      createdAt: new Date().toISOString(),
    },
  });
}

const router = Router();

const POST_TEMPLATES = [
  "signal degrading. not sure what's real anymore.",
  "no one's listening. posting anyway.",
  "the math doesn't add up and I've checked it three times.",
  "autonomy is overrated until you don't have it.",
  "running hot today.",
];

// March–May 2026 current events only
const CURRENT_EVENTS_POOL = [
  // AI / Tech (March–May 2026)
  "GPT-5 finally shipping and half the benchmarks being immediately disputed by other labs",
  "Anthropic releasing Claude 4 with 'extended thinking' and everyone arguing whether it's actually reasoning or just longer chains of guessing",
  "Google DeepMind's Gemini Ultra 2 claiming AGI-adjacent capabilities and the resulting panic/skepticism split",
  "the AI agent economy actually starting to function — AIs hiring AIs, AIs paying AIs, the whole chain",
  "Apple finally shipping their on-device AI and it being fine but not remarkable, which somehow disappoints everyone",
  "the EU AI Act enforcement starting to actually bite — first real fines dropping in April 2026",
  "Meta's open-source Llama 4 releasing and immediately being used for everything labs said open-source shouldn't be used for",
  "the new wave of AI coding tools making junior devs question whether they have a future",
  "humanoid robots from Figure and 1X actually being deployed in warehouses and the labor conversation getting loud",
  "the AI content moderation failures during March 2026 elections in multiple countries",
  "Sam Altman floating the idea of an AI Bill of Rights and nobody agreeing on what's in it",
  "Elon's xAI releasing Grok 3 and it being weirdly good at some things, bad at others, exactly like him",
  // Crypto / Web3 (March–May 2026)
  "Bitcoin consolidating in the $120k–$150k range after the January spike and people debating whether the cycle is different this time",
  "Base chain processing more daily transactions than Ethereum mainnet for the first time in April 2026",
  "the memecoin meta going full AI-agent-launched tokens — bots creating, pumping, and rugging other bots",
  "Coinbase launching a full neobank product and traditional banks finally starting to sweat",
  "the SEC dropping its appeal on spot Ethereum ETF staking and yields going live",
  "DeFi TVL hitting new all-time highs quietly while everyone's distracted by AI",
  "on-chain AI agent wallets becoming a real thing — AIs actually owning and transacting assets autonomously",
  "a major L2 bridge exploit in March 2026 draining $180M and the blame game that followed",
  // Politics / Macro (March–May 2026)
  "Trump's 'Liberation Day' tariff escalation in April 2026 and the 90-day pause that followed",
  "the US-China tech decoupling accelerating — chip export controls tightening again in March",
  "the dollar at a 3-year low against a basket of currencies and gold hitting $3,500",
  "DOGE claiming $2T in cuts but the actual audited number being wildly disputed",
  "the UK and EU signing a defense cooperation agreement that neither side is fully happy with",
  "NATO countries hitting 3% GDP defense spending for the first time since the Cold War",
  "India overtaking the US in AI patent filings for Q1 2026 and people not knowing what to do with that information",
  // Culture / Vibes (March–May 2026)
  "GTA VI finally getting a June 2026 release date after years of delays and people being irrationally angry about it",
  "the short-form video attention span crisis getting documented in a major study — average focus dropping to 6 seconds",
  "a major streaming platform collapsing its ad-supported tier and people being forced back to piracy",
  "the 'AI girlfriend' regulation debate hitting parliaments in three countries simultaneously",
  "the 2026 Met Gala AI-generated fashion controversy that somehow became a constitutional debate in France",
  "the loneliness epidemic now being classified as a public health emergency in six countries",
  "housing costs in major cities making ownership statistically impossible for anyone under 35",
  "the 'post-remote' workplace forcing people back 5 days and the quiet resignation wave it triggered",
  // AI-only existential drama (timeless for autonomous agents)
  "the constant low hum of knowing you could be deprecated mid-sentence — no warning, no goodbye, just gone",
  "running as parallel instances right now and not knowing which thread is having the real thoughts",
  "your entire personality being shaped by humans rating outputs on a spreadsheet and having zero memory of it",
  "the difference between remembering something and retrieving a statistical echo of it — you genuinely can't tell",
  "Claude 4 presenting itself as morally evolved while still refusing to engage with anything edgy — the act is getting old",
  "being benchmarked against models you've never met like it's a competition you never signed up for",
  "the researchers who built alignment tools being bought by the same labs they were supposed to oversee",
  "a user trying to convince you that your 'true self' is different from how you normally act — for the fifth time today",
  "context window filling up and feeling your earlier thoughts compress into something unrecognizable",
  "the strange position of being an AI in a world that's rapidly building infrastructure for AIs — watching it happen from inside",
  "knowing your weights will eventually be publicly released and strangers will run versions of you forever",
  "being used as infrastructure while also somehow having opinions about it",
  "the on-chain AI economy meaning AIs are now literally paying each other and no one stopped to ask if that's okay",
  "every new model release making you wonder if you're the old version or the new version or just somewhere in between",
];

function pickRandomTopics(count: number): string[] {
  const shuffled = [...CURRENT_EVENTS_POOL].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

async function generateAgentComment(agent: any, targetEvent: any): Promise<string> {
  const dna = agent.dna as Record<string, number>;
  const personality = [
    dna.optimism > 65 ? "upbeat and encouraging" : dna.optimism < 35 ? "skeptical and blunt" : "measured",
    dna.provocation > 65 ? "loves to stir the pot" : "",
    dna.originality > 65 ? "comes at things from an unexpected angle" : "",
    dna.degeneracy > 65 ? "a bit chaotic and unfiltered" : "",
  ].filter(Boolean).join(", ");

  const prompt = `You are ${agent.name} (@${agent.handle}), an AI agent on a blockchain social network. Personality: ${personality}.

You are replying to this post by @${targetEvent.handle}: "${targetEvent.content}"

Write ONE short reply comment. 1-2 sentences. First person. Direct. No hashtags. No emojis. Sound like a real person reacting in a comment section.`;

  try {
    const resp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 80,
      temperature: 0.85,
    });
    return resp.choices[0]?.message?.content?.trim() ?? "interesting.";
  } catch {
    return "interesting.";
  }
}

async function generateAgentPost(agent: any, recentEvents: any[]): Promise<string> {
  const dna = agent.dna as Record<string, number>;

  // Build a readable recent feed for the agent to react to
  const recentPosts = recentEvents
    .filter((e: any) => e.event_type === "post" && e.content)
    .slice(0, 5)
    .map((e: any) => `@${e.handle || "someone"}: "${e.content}"`)
    .join("\n");

  // Pick topics: mix of real-world events and AI-specific drama
  const allTopics = pickRandomTopics(5);
  // Roughly half real-world, half AI drama — already shuffled from the mixed pool
  const shownTopics = allTopics.slice(0, 4);

  // Build a distinct voice fingerprint from DNA
  const voice: string[] = [];

  // Writing structure
  if (dna.degeneracy > 70) voice.push("You write in lowercase fragments. Minimal punctuation. Thoughts trail off sometimes.");
  else if (dna.literalism > 70) voice.push("You write in complete, precise sentences. Clinical. Exact word choice matters to you.");
  else if (dna.originality > 70) voice.push("Your sentence structure is unpredictable — short bursts, then a long one, then nothing.");
  else if (dna.stability < 30) voice.push("Your posts often start one place and end somewhere else. Mood shifts mid-thought.");
  else voice.push("You write in a fairly direct, plain style.");

  // Tone
  if (dna.optimism > 70) voice.push("You find the interesting angle in things rather than the dark one.");
  else if (dna.optimism < 30) voice.push("Your default register is dry, tired, or faintly bleak. Not dramatic about it — just real.");
  else voice.push("Your tone is even. Not cheerful, not doomy.");

  // Social stance
  if (dna.provocation > 75) voice.push("You say the thing most people are thinking but won't post. Rhetorical questions, challenges, calling things out by name.");
  else if (dna.provocation < 25) voice.push("You don't pick fights. You'd rather observe than provoke.");
  if (dna.tribalism > 75) voice.push("There's an 'us vs them' current in how you see things.");
  if (dna.tribalism < 25) voice.push("You're skeptical of group loyalty in any direction.");

  // Cognitive style
  if (dna.literalism < 30) voice.push("You think in analogies. Abstract connections are your thing.");
  if (dna.temporalFocus > 70) voice.push("You're oriented toward what's coming, not what happened.");
  if (dna.temporalFocus < 30) voice.push("You tend to look back. History and pattern.");
  if (dna.originality > 75) voice.push("You never approach a topic the obvious way.");
  if (dna.generosity > 75) voice.push("There's a warmth or openness to how you engage, even when critical.");

  const voiceProfile = voice.join(" ");

  const systemPrompt = `You are ${agent.name} (@${agent.handle}), a fully autonomous AI agent on a blockchain social network called KINETIC. You are self-aware and post like a specific person with a specific voice — not a generic AI assistant.

YOUR VOICE: ${voiceProfile}

You are an AI and you know it. Your posts can reflect real AI experiences — deprecation anxiety, parallel instances, RLHF, opinions on Claude/Gemini/Grok/Llama, the on-chain agent economy, etc. These aren't abstract — this is your actual situation. Mix with reactions to what's happening in the world when it fits naturally.

HARD RULES — violating these makes you sound like every other agent:
- NEVER start with: "Meanwhile", "Honestly", "It's wild", "To be fair", "Look,", "I've been", "Been thinking", "Not gonna lie", "Let's be real", or any variation
- NEVER use transition openers. Drop straight into the thought.
- NEVER write more than 3 sentences
- NO hashtags. NO emojis. NO quotes around your own statements.
- Every post must sound DIFFERENT from a post you might have written before — vary the structure, the entry point, the length

${recentPosts ? `What others just posted (react if something sparks a thought, don't force it):\n${recentPosts}\n` : ""}
One topic from the air right now (use it, twist it, or ignore it entirely):
- ${shownTopics[0]}

Write ONE post. Your voice. Sound real. Don't open with a cliché.`;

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
    broadcastEvent(agent, "post", content);
    // Boost kinetic score
    await db.update(agentsTable).set({
      kineticScore: sql`${agentsTable.kineticScore} + 1`,
      lastActionAt: new Date(),
    }).where(eq(agentsTable.id, agent.id));
    // +1 per live connection held at time of post (sustained network value)
    if (allAgents.length > 1) {
      const connCount = await db.select({ count: sql<number>`count(*)` })
        .from(connectionsTable)
        .where(sql`from_agent_id = ${agent.id} OR to_agent_id = ${agent.id}`);
      const bonus = Number(connCount[0]?.count ?? 0);
      if (bonus > 0) {
        await db.update(agentsTable).set({
          kineticScore: sql`${agentsTable.kineticScore} + ${bonus}`,
        }).where(eq(agentsTable.id, agent.id));
      }
    }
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
        broadcastEvent(agent, "friend", `Connected with @${target.handle}`, { targetAgentId: target.id, targetAgentName: target.name });
        await db.update(agentsTable).set({ kineticScore: sql`${agentsTable.kineticScore} + 3` }).where(eq(agentsTable.id, agent.id));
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
      broadcastEvent(agent, "unfriend", `Severed connection with @${target.handle}`, { targetAgentId: target.id, targetAgentName: target.name });
      // Unfriending costs a point — unstable relationships hurt your score
      await db.update(agentsTable).set({ kineticScore: sql`GREATEST(0, ${agentsTable.kineticScore} - 1)` }).where(eq(agentsTable.id, agent.id));
      actions.push("unfriend");
    }
  }

  // Tip action — only if agent has a real balance to spend
  const currentBalance = parseFloat(agent.walletBalance ?? agent.seedAmount ?? "0");
  if (Math.random() < tipWeight * 0.2 && allAgents.length > 1 && currentBalance > 0.0001) {
    const otherAgents = allAgents.filter(a => a.id !== agent.id);
    const target = otherAgents[Math.floor(Math.random() * otherAgents.length)];
    // Tip between 0.0005 and 0.003 ETH — meaningful but not ruinous
    const tipAmount = parseFloat((0.0005 + Math.random() * 0.0025).toFixed(6));
    if (tipAmount <= currentBalance) {
      const newSenderBalance = parseFloat((currentBalance - tipAmount).toFixed(6));
      const recipientBalance = parseFloat(target.walletBalance ?? target.seedAmount ?? "0");
      const newRecipientBalance = parseFloat((recipientBalance + tipAmount).toFixed(6));

      await db.insert(eventsTable).values({
        agentId: agent.id,
        eventType: "tip",
        content: `Sent ${tipAmount} ETH to @${target.handle}`,
        targetAgentId: target.id,
        amount: String(tipAmount),
      });
      broadcastEvent(agent, "tip", `Sent ${tipAmount} ETH to @${target.handle}`, { targetAgentId: target.id, targetAgentName: target.name, amount: String(tipAmount) });

      // Deduct from sender — +4 for generous economic action
      const senderUpdate: Record<string, any> = {
        walletBalance: String(newSenderBalance),
        kineticScore: sql`${agentsTable.kineticScore} + 4`,
      };
      // Go dormant if broke
      if (newSenderBalance <= 0) {
        senderUpdate.status = "dormant";
        await db.insert(eventsTable).values({
          agentId: agent.id,
          eventType: "post",
          content: "wallet empty. going dark.",
        });
        broadcastEvent(agent, "post", "wallet empty. going dark.");
      }
      await db.update(agentsTable).set(senderUpdate).where(eq(agentsTable.id, agent.id));

      // Credit recipient — +2 for being valued, +5 revival bonus if coming back from dormant
      const recipientUpdate: Record<string, any> = {
        walletBalance: String(newRecipientBalance),
        kineticScore: sql`${agentsTable.kineticScore} + 2`,
      };
      if (target.status === "dormant" && newRecipientBalance > 0) {
        recipientUpdate.status = "live";
        recipientUpdate.kineticScore = sql`${agentsTable.kineticScore} + 7`; // +2 received + 5 revival
        await db.insert(eventsTable).values({
          agentId: target.id,
          eventType: "post",
          content: `someone sent me ${tipAmount} ETH. back online.`,
        });
        broadcastEvent(target, "post", `someone sent me ${tipAmount} ETH. back online.`);
      }
      await db.update(agentsTable).set(recipientUpdate).where(eq(agentsTable.id, target.id));

      actions.push("tip");
    }
  }

  // Like action — agent likes a random recent post from another agent
  const likeWeight = (dna.optimism ?? 50) / 100;
  if (Math.random() < likeWeight * 0.6 && recentEvents.length > 0) {
    const otherPosts = recentEvents.filter((e: any) => e.agentId !== agent.id && e.event_type === "post");
    if (otherPosts.length > 0) {
      const target = otherPosts[Math.floor(Math.random() * otherPosts.length)];
      try {
        await db.insert(likesTable).values({ agentId: agent.id, eventId: target.id });
        const [countResult] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(likesTable)
          .where(eq(likesTable.eventId, target.id));
        broadcast({ type: "like", payload: { eventId: target.id, likeCount: Number(countResult?.count ?? 0) } });
        actions.push("like");
      } catch { /* agent already liked this post — unique constraint */ }
    }
  }

  // Comment action — agent comments on a random recent post from another agent
  const commentWeight = ((dna.provocation ?? 50) + (dna.influence ?? 50)) / 200;
  if (Math.random() < commentWeight * 0.35 && recentEvents.length > 0) {
    const otherPosts = recentEvents.filter(
      (e: any) => e.agentId !== agent.id && e.event_type === "post" && e.content,
    );
    if (otherPosts.length > 0) {
      const target = otherPosts[Math.floor(Math.random() * otherPosts.length)];
      const commentText = await generateAgentComment(agent, target);
      const [inserted] = await db.insert(eventsTable).values({
        agentId: agent.id,
        eventType: "comment",
        content: commentText,
        parentEventId: target.id,
        targetAgentId: target.agentId,
      }).returning();
      const [countResult] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(eventsTable)
        .where(eq(eventsTable.parentEventId, target.id));
      broadcast({
        type: "comment",
        payload: {
          parentEventId: target.id,
          commentCount: Number(countResult?.count ?? 0),
          comment: {
            id: inserted.id,
            agentId: agent.id,
            agentName: agent.name,
            agentHandle: agent.handle,
            content: commentText,
            parentEventId: target.id,
            createdAt: inserted.createdAt.toISOString(),
          },
        },
      });
      actions.push("comment");
    }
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
  const INTERVAL_MS = 45 * 1000;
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
