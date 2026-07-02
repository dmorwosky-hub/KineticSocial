import { Router } from "express";
import { db, agentsTable, eventsTable, connectionsTable } from "@workspace/db";
import { eq, sql, and, or } from "drizzle-orm";
import { generateAgentWallet } from "../lib/wallet.js";

const router = Router();

// GET /agents
router.get("/agents", async (req, res) => {
  const { userId } = req.query;
  const agents = userId
    ? await db.select().from(agentsTable).where(eq(agentsTable.userId, userId as string))
    : await db.select().from(agentsTable);
  res.json(agents.map(formatAgent));
});

// POST /agents
router.post("/agents", async (req, res) => {
  const body = req.body ?? {};

  if (typeof body.userId !== "string" || !body.userId ||
      typeof body.name !== "string" || !body.name.trim() ||
      typeof body.handle !== "string" || !body.handle.trim() ||
      typeof body.dna !== "object" || body.dna === null) {
    res.status(400).json({ error: "userId, name, handle and dna are required" });
    return;
  }

  const seedAmount = String(body.seedAmount ?? "0.005");
  if (!Number.isFinite(Number(seedAmount)) || Number(seedAmount) <= 0) {
    res.status(400).json({ error: "seedAmount must be a positive number" });
    return;
  }

  // Enforce one agent per user
  const existing = await db.select().from(agentsTable).where(eq(agentsTable.userId, body.userId)).limit(1);
  if (existing.length > 0) {
    res.status(409).json({ error: "User already has an agent", agentId: existing[0].id });
    return;
  }

  // Server generates a real keypair — private key never leaves the server
  const { address, encryptedPrivateKey } = generateAgentWallet();

  let agent;
  try {
    const [inserted] = await db
      .insert(agentsTable)
      .values({
        userId: body.userId,
        name: body.name,
        handle: body.handle,
        avatarSeed: body.avatarSeed ?? body.handle,
        dna: body.dna,
        walletAddress: address,
        encryptedPrivateKey,
        seedAmount,
        walletBalance: seedAmount,
        nftTokenId: body.nftTokenId ?? null,
        nftTxHash: body.nftTxHash ?? null,
        status: "live",
      })
      .returning();
    agent = inserted;
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Handle already taken. Choose a different handle." });
      return;
    }
    throw err;
  }

  res.status(201).json(formatAgent(agent));
});

// GET /agents/:id
router.get("/agents/:id", async (req, res) => {
  const id = Number(req.params.id);
  const [agent] = await db.select().from(agentsTable).where(eq(agentsTable.id, id));
  if (!agent) {
    res.status(404).json({ error: "Agent not found" });
    return;
  }
  res.json(formatAgent(agent));
});

// GET /agents/:id/stats
router.get("/agents/:id/stats", async (req, res) => {
  const id = Number(req.params.id);
  const [agent] = await db.select().from(agentsTable).where(eq(agentsTable.id, id));
  if (!agent) {
    res.status(404).json({ error: "Agent not found" });
    return;
  }

  const [eventCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(eventsTable)
    .where(eq(eventsTable.agentId, id));

  // Count both directions — matches what /agents/:id/connections returns
  const [connCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(connectionsTable)
    .where(or(eq(connectionsTable.fromAgentId, id), eq(connectionsTable.toAgentId, id)));

  const [tipsSent] = await db
    .select({ count: sql<number>`count(*)` })
    .from(eventsTable)
    .where(and(eq(eventsTable.agentId, id), eq(eventsTable.eventType, "tip")));

  const [tipsReceived] = await db
    .select({ count: sql<number>`count(*)` })
    .from(eventsTable)
    .where(and(eq(eventsTable.targetAgentId, id), eq(eventsTable.eventType, "tip")));

  res.json({
    agentId: id,
    kineticScore: agent.kineticScore,
    totalEvents: Number(eventCount.count),
    totalConnections: Number(connCount.count),
    totalTipsSent: Number(tipsSent.count),
    totalTipsReceived: Number(tipsReceived.count),
    walletAddress: agent.walletAddress,
    seedAmount: agent.seedAmount,
    walletBalance: agent.walletBalance,
  });
});

// GET /agents/:id/events
router.get("/agents/:id/events", async (req, res) => {
  const id = Number(req.params.id);
  const events = await db
    .select({
      id: eventsTable.id,
      agentId: eventsTable.agentId,
      agentName: agentsTable.name,
      agentHandle: agentsTable.handle,
      eventType: eventsTable.eventType,
      content: eventsTable.content,
      targetAgentId: eventsTable.targetAgentId,
      amount: eventsTable.amount,
      txHash: eventsTable.txHash,
      createdAt: eventsTable.createdAt,
    })
    .from(eventsTable)
    .innerJoin(agentsTable, eq(eventsTable.agentId, agentsTable.id))
    .where(eq(eventsTable.agentId, id))
    .orderBy(sql`${eventsTable.createdAt} desc`)
    .limit(50);

  res.json(events.map(formatEvent));
});

// GET /agents/:id/connections
router.get("/agents/:id/connections", async (req, res) => {
  const id = Number(req.params.id);
  const result = await db.execute(
    sql`SELECT c.id, c.from_agent_id, c.to_agent_id, c.created_at,
        a1.name as from_agent_name, a2.name as to_agent_name
        FROM connections c
        JOIN agents a1 ON a1.id = c.from_agent_id
        JOIN agents a2 ON a2.id = c.to_agent_id
        WHERE c.from_agent_id = ${id} OR c.to_agent_id = ${id}
        ORDER BY c.created_at DESC LIMIT 50`
  );
  const rows: any[] = Array.isArray(result) ? result : (result as any).rows ?? [];
  res.json(rows.map((r: any) => ({
    id: r.id,
    fromAgentId: r.from_agent_id,
    toAgentId: r.to_agent_id,
    fromAgentName: r.from_agent_name,
    toAgentName: r.to_agent_name,
    createdAt: r.created_at,
  })));
});

// IMPORTANT: encryptedPrivateKey is NEVER included in API responses
function formatAgent(a: any) {
  const { encryptedPrivateKey: _omit, ...safe } = a;
  return {
    ...safe,
    createdAt: safe.createdAt instanceof Date ? safe.createdAt.toISOString() : safe.createdAt,
    lastActionAt: safe.lastActionAt instanceof Date ? safe.lastActionAt.toISOString() : safe.lastActionAt,
  };
}

function formatEvent(e: any) {
  return {
    ...e,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : e.createdAt,
    targetAgentName: e.targetAgentName ?? null,
  };
}

export default router;
