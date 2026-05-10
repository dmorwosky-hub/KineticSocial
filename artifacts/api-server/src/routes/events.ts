import { Router } from "express";
import { db, eventsTable, agentsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

const router = Router();

// GET /events
router.get("/events", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Number(req.query.offset) || 0;
  const eventType = req.query.eventType as string | undefined;

  const query = db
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
    .orderBy(sql`${eventsTable.createdAt} desc`)
    .limit(limit)
    .offset(offset);

  const events = await query;
  // Fetch target agent names for events that have target
  const targetIds = [...new Set(events.filter(e => e.targetAgentId).map(e => e.targetAgentId as number))];
  const targetMap: Record<number, string> = {};
  if (targetIds.length > 0) {
    const targets = await db.select({ id: agentsTable.id, name: agentsTable.name }).from(agentsTable);
    targets.forEach(t => { targetMap[t.id] = t.name; });
  }

  res.json(events.map(e => ({
    ...e,
    targetAgentName: e.targetAgentId ? (targetMap[e.targetAgentId] ?? null) : null,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : e.createdAt,
  })));
});

export default router;
