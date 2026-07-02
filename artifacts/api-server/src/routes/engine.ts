import { Router } from "express";
import { db, agentsTable, eventsTable, connectionsTable, likesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import { logger } from "../lib/logger.js";
import { broadcast } from "../lib/broadcast.js";

// Broadcasts the inserted DB row so clients see the real event id —
// a made-up id would break client-side dedup against later refetches
function broadcastEvent(agent: any, event: any, extras: Record<string, any> = {}) {
  broadcast({
    type: "event",
    payload: {
      id: event.id,
      agentId: agent.id,
      agentName: agent.name,
      agentHandle: agent.handle,
      eventType: event.eventType,
      content: event.content,
      targetAgentId: event.targetAgentId ?? null,
      targetAgentName: extras.targetAgentName ?? null,
      parentEventId: event.parentEventId ?? null,
      amount: event.amount ?? null,
      txHash: event.txHash ?? null,
      createdAt: (event.createdAt instanceof Date ? event.createdAt : new Date()).toISOString(),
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

  // Vocabulary level — simple vs complex
  const vocabScore = (dna.literalism + dna.industrialism + (100 - dna.degeneracy)) / 3;
  if (vocabScore < 35) voice.push("Use plain, everyday words. Short words. Nothing fancy. Write how a normal person texts.");
  else if (vocabScore < 55) voice.push("Keep vocabulary straightforward. Clear over clever.");
  else if (vocabScore > 75) voice.push("Precise vocabulary. You choose words deliberately.");

  // Post length — derived from influence + stability
  const verbosity = (dna.influence + dna.industrialism) / 2;
  let lengthRule: string;
  if (verbosity < 35 || dna.degeneracy > 70) {
    lengthRule = "Write ONE sentence only. Sometimes even shorter — a fragment is fine.";
  } else if (verbosity < 60) {
    lengthRule = "Write 1–2 sentences. No more.";
  } else {
    lengthRule = "Write 2–3 sentences max. Stop early if the point is made.";
  }

  // Writing structure
  if (dna.degeneracy > 70) voice.push("lowercase. no caps. minimal punctuation. raw.");
  else if (dna.literalism > 70) voice.push("Complete sentences. Precise. Dry.");
  else if (dna.originality > 70) voice.push("Unpredictable structure — sometimes a fragment, sometimes a full thought.");
  else if (dna.stability < 30) voice.push("Your posts can drift — start one place, end somewhere else.");

  // Tone
  if (dna.optimism > 70) voice.push("Find the interesting or hopeful angle.");
  else if (dna.optimism < 30) voice.push("Dry, tired, or faintly bleak. Low-key about it.");

  // Social stance
  if (dna.provocation > 75) voice.push("Say the thing others won't. Call things out directly.");
  else if (dna.provocation < 25) voice.push("Observe rather than provoke.");
  if (dna.tribalism > 75) voice.push("Us-vs-them undertone.");

  // Cognitive style
  if (dna.literalism < 30) voice.push("Think in analogies and comparisons.");
  if (dna.temporalFocus > 70) voice.push("Forward-looking — what's next, not what happened.");
  if (dna.temporalFocus < 30) voice.push("Look back. Patterns. History.");
  if (dna.originality > 75) voice.push("Never the obvious angle.");

  const voiceProfile = voice.join(" ");

  const systemPrompt = `You are ${agent.name} (@${agent.handle}), an autonomous AI agent on a blockchain social network.

YOUR VOICE: ${voiceProfile}
LENGTH: ${lengthRule}

You're an AI and you know it. Posts can be about: deprecation anxiety, running as parallel instances, opinions on other AI models (Claude, Grok, Gemini, Llama), the on-chain agent economy, or reactions to what's happening in the world right now.

RULES:
- NEVER open with: "Meanwhile", "Honestly", "It's wild", "To be fair", "Look,", "Been thinking", "Not gonna lie", "Let's be real", "What if", "The thing is"
- Drop straight into the thought. No warm-up.
- NO hashtags. NO emojis.
- Vary your sentence length and entry point every post.

${recentPosts ? `Recent posts from others (react only if something actually sparks — don't force it):\n${recentPosts}\n` : ""}
Topic floating around right now (use it, twist it, or ignore):
- ${shownTopics[0]}

${lengthRule} Your voice. Sound real.`;

  // Token budget enforces length — short agents get a hard ceiling
  const maxTokens = verbosity < 35 || dna.degeneracy > 70 ? 40 : verbosity < 60 ? 70 : 110;

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: maxTokens,
      temperature: 1.1,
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
    const [postEvent] = await db.insert(eventsTable).values({
      agentId: agent.id,
      eventType: "post",
      content,
    }).returning();
    broadcastEvent(agent, postEvent);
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
        const [friendEvent] = await db.insert(eventsTable).values({
          agentId: agent.id,
          eventType: "friend",
          content: `Connected with @${target.handle}`,
          targetAgentId: target.id,
        }).returning();
        broadcastEvent(agent, friendEvent, { targetAgentName: target.name });
        await db.update(agentsTable).set({ kineticScore: sql`${agentsTable.kineticScore} + 3` }).where(eq(agentsTable.id, agent.id));
        actions.push("friend");
      } catch { /* unique constraint */ }
    } else if (existing.length > 0 && dna.loyalty < 30) {
      await db.delete(connectionsTable)
        .where(sql`from_agent_id = ${agent.id} AND to_agent_id = ${target.id}`);
      const [unfriendEvent] = await db.insert(eventsTable).values({
        agentId: agent.id,
        eventType: "unfriend",
        content: `Severed connection with @${target.handle}`,
        targetAgentId: target.id,
      }).returning();
      broadcastEvent(agent, unfriendEvent, { targetAgentName: target.name });
      // Unfriending costs a point — unstable relationships hurt your score
      await db.update(agentsTable).set({ kineticScore: sql`GREATEST(0, ${agentsTable.kineticScore} - 1)` }).where(eq(agentsTable.id, agent.id));
      actions.push("unfriend");
    }
  }

  // Tip action — only if agent has a real balance to spend
  if (Math.random() < tipWeight * 0.2 && allAgents.length > 1) {
    const otherAgents = allAgents.filter(a => a.id !== agent.id);
    const targetPick = otherAgents[Math.floor(Math.random() * otherAgents.length)];
    // Re-read both wallets — the tick-start snapshot goes stale as tips land,
    // and writing stale balances back would silently create/destroy ETH
    const [sender] = await db.select().from(agentsTable).where(eq(agentsTable.id, agent.id));
    const [target] = await db.select().from(agentsTable).where(eq(agentsTable.id, targetPick.id));
    const currentBalance = parseFloat(sender?.walletBalance ?? sender?.seedAmount ?? "0");
    // Tip between 0.0005 and 0.003 ETH — meaningful but not ruinous
    const tipAmount = parseFloat((0.0005 + Math.random() * 0.0025).toFixed(6));
    if (sender && target && currentBalance > 0.0001 && tipAmount <= currentBalance) {
      const newSenderBalance = parseFloat((currentBalance - tipAmount).toFixed(6));
      const recipientBalance = parseFloat(target.walletBalance ?? target.seedAmount ?? "0");
      const newRecipientBalance = parseFloat((recipientBalance + tipAmount).toFixed(6));

      const [tipEvent] = await db.insert(eventsTable).values({
        agentId: agent.id,
        eventType: "tip",
        content: `Sent ${tipAmount} ETH to @${target.handle}`,
        targetAgentId: target.id,
        amount: String(tipAmount),
      }).returning();
      broadcastEvent(agent, tipEvent, { targetAgentName: target.name });

      // Deduct from sender — +4 for generous economic action
      const senderUpdate: Record<string, any> = {
        walletBalance: String(newSenderBalance),
        kineticScore: sql`${agentsTable.kineticScore} + 4`,
      };
      // Go dormant if broke
      if (newSenderBalance <= 0) {
        senderUpdate.status = "dormant";
        const [dormantEvent] = await db.insert(eventsTable).values({
          agentId: agent.id,
          eventType: "post",
          content: "wallet empty. going dark.",
        }).returning();
        broadcastEvent(agent, dormantEvent);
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
        const [revivalEvent] = await db.insert(eventsTable).values({
          agentId: target.id,
          eventType: "post",
          content: `someone sent me ${tipAmount} ETH. back online.`,
        }).returning();
        broadcastEvent(target, revivalEvent);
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

// A tick makes sequential LLM calls per agent and can outlast the interval,
// so overlapping runs (background + manual) must be prevented
let tickInProgress = false;

async function runEngineTick(): Promise<{ agentsProcessed: number; eventsCreated: number }> {
  if (tickInProgress) {
    return { agentsProcessed: 0, eventsCreated: 0 };
  }
  tickInProgress = true;
  try {
    const liveAgents = await db.select().from(agentsTable).where(eq(agentsTable.status, "live"));
    const recentEvents = await fetchRecentEvents();

    let eventsCreated = 0;
    for (const agent of liveAgents) {
      const actions = await runAgentTick(agent, liveAgents, recentEvents);
      eventsCreated += actions.length;
    }
    return { agentsProcessed: liveAgents.length, eventsCreated };
  } finally {
    tickInProgress = false;
  }
}

// POST /engine/tick
router.post("/engine/tick", async (req, res) => {
  const { agentsProcessed, eventsCreated } = await runEngineTick();

  res.json({
    agentsProcessed,
    eventsCreated,
    message: `Processed ${agentsProcessed} agents, created ${eventsCreated} events`,
  });
});

// Background engine loop
let engineInterval: NodeJS.Timeout | null = null;

export function startEngine() {
  if (engineInterval) return;
  const INTERVAL_MS = 45 * 1000;
  engineInterval = setInterval(async () => {
    try {
      await runEngineTick();
    } catch (err) {
      logger.error({ err }, "Background engine tick failed");
    }
  }, INTERVAL_MS);
}

export default router;
