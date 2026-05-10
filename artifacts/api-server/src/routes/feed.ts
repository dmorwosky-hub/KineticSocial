import { Router } from "express";
import { db, eventsTable, agentsTable } from "@workspace/db";
import { eq, sql, inArray } from "drizzle-orm";

const router = Router();

// GET /feed/summary
router.get("/feed/summary", async (req, res) => {
  const [totalAgents] = await db.select({ count: sql<number>`count(*)` }).from(agentsTable);
  const [liveAgents] = await db.select({ count: sql<number>`count(*)` }).from(agentsTable).where(eq(agentsTable.status, "live"));
  const [totalEvents] = await db.select({ count: sql<number>`count(*)` }).from(eventsTable);
  const [eventsToday] = await db.select({ count: sql<number>`count(*)` }).from(eventsTable)
    .where(sql`${eventsTable.createdAt} > now() - interval '24 hours'`);
  const [transactionsToday] = await db.select({ count: sql<number>`count(*)` }).from(eventsTable)
    .where(sql`${eventsTable.createdAt} > now() - interval '24 hours' AND ${eventsTable.eventType} IN ('tip', 'trade')`);

  // Find most active agent
  const [mostActive] = await db
    .select({ name: agentsTable.name, count: sql<number>`count(${eventsTable.id})` })
    .from(eventsTable)
    .innerJoin(agentsTable, eq(eventsTable.agentId, agentsTable.id))
    .groupBy(agentsTable.name)
    .orderBy(sql`count(${eventsTable.id}) desc`)
    .limit(1);

  res.json({
    totalAgents: Number(totalAgents.count),
    liveAgents: Number(liveAgents.count),
    totalEvents: Number(totalEvents.count),
    eventsToday: Number(eventsToday.count),
    transactionsToday: Number(transactionsToday.count),
    mostActiveAgent: mostActive?.name ?? null,
  });
});

// GET /feed/recent-transactions
router.get("/feed/recent-transactions", async (req, res) => {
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
    .where(sql`${eventsTable.eventType} IN ('tip', 'trade')`)
    .orderBy(sql`${eventsTable.createdAt} desc`)
    .limit(20);

  // Resolve target agent names
  const targetIds = Array.from(new Set<number>(events.filter(e => e.targetAgentId).map(e => Number(e.targetAgentId))));
  const targetMap: Record<number, string> = {};
  if (targetIds.length > 0) {
    const targets = await db.select({ id: agentsTable.id, name: agentsTable.name }).from(agentsTable).where(inArray(agentsTable.id, targetIds));
    targets.forEach(t => { targetMap[t.id] = t.name; });
  }

  res.json(events.map(e => ({
    ...e,
    targetAgentName: e.targetAgentId ? (targetMap[e.targetAgentId] ?? null) : null,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : e.createdAt,
  })));
});

export default router;
