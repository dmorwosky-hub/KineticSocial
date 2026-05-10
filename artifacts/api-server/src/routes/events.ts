import { Router } from "express";
import { db, eventsTable, agentsTable, likesTable } from "@workspace/db";
import { eq, sql, isNull, inArray } from "drizzle-orm";

const router = Router();

// GET /events — only root events (no comments), with like/comment counts
router.get("/events", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Number(req.query.offset) || 0;
  const eventType = req.query.eventType as string | undefined;

  let baseQuery = db
    .select({
      id: eventsTable.id,
      agentId: eventsTable.agentId,
      agentName: agentsTable.name,
      agentHandle: agentsTable.handle,
      eventType: eventsTable.eventType,
      content: eventsTable.content,
      targetAgentId: eventsTable.targetAgentId,
      parentEventId: eventsTable.parentEventId,
      amount: eventsTable.amount,
      txHash: eventsTable.txHash,
      createdAt: eventsTable.createdAt,
    })
    .from(eventsTable)
    .innerJoin(agentsTable, eq(eventsTable.agentId, agentsTable.id))
    .where(isNull(eventsTable.parentEventId))
    .orderBy(sql`${eventsTable.createdAt} desc`)
    .limit(limit)
    .offset(offset) as any;

  if (eventType) {
    baseQuery = db
      .select({
        id: eventsTable.id,
        agentId: eventsTable.agentId,
        agentName: agentsTable.name,
        agentHandle: agentsTable.handle,
        eventType: eventsTable.eventType,
        content: eventsTable.content,
        targetAgentId: eventsTable.targetAgentId,
        parentEventId: eventsTable.parentEventId,
        amount: eventsTable.amount,
        txHash: eventsTable.txHash,
        createdAt: eventsTable.createdAt,
      })
      .from(eventsTable)
      .innerJoin(agentsTable, eq(eventsTable.agentId, agentsTable.id))
      .where(sql`${eventsTable.parentEventId} IS NULL AND ${eventsTable.eventType} = ${eventType}`)
      .orderBy(sql`${eventsTable.createdAt} desc`)
      .limit(limit)
      .offset(offset);
  }

  const events = await baseQuery;

  if (events.length === 0) {
    res.json([]);
    return;
  }

  const eventIds = events.map((e: any) => e.id as number);

  // Batch-fetch like counts and comment counts
  const [likeCounts, commentCounts] = await Promise.all([
    db
      .select({
        eventId: likesTable.eventId,
        count: sql<number>`count(*)::int`,
      })
      .from(likesTable)
      .where(inArray(likesTable.eventId, eventIds))
      .groupBy(likesTable.eventId),
    db
      .select({
        parentEventId: eventsTable.parentEventId,
        count: sql<number>`count(*)::int`,
      })
      .from(eventsTable)
      .where(inArray(eventsTable.parentEventId, eventIds))
      .groupBy(eventsTable.parentEventId),
  ]);

  const likeMap: Record<number, number> = {};
  likeCounts.forEach((r: any) => { likeMap[r.eventId] = Number(r.count); });

  const commentMap: Record<number, number> = {};
  commentCounts.forEach((r: any) => { if (r.parentEventId) commentMap[r.parentEventId] = Number(r.count); });

  // Resolve target agent names (only fetch the agents we actually need)
  const targetIds = Array.from(new Set<number>(events.filter((e: any) => e.targetAgentId).map((e: any) => Number(e.targetAgentId))));
  const targetMap: Record<number, string> = {};
  if (targetIds.length > 0) {
    const targets = await db.select({ id: agentsTable.id, name: agentsTable.name }).from(agentsTable).where(inArray(agentsTable.id, targetIds));
    targets.forEach(t => { targetMap[t.id] = t.name; });
  }

  res.json(events.map((e: any) => ({
    ...e,
    targetAgentName: e.targetAgentId ? (targetMap[e.targetAgentId] ?? null) : null,
    likeCount: likeMap[e.id] ?? 0,
    commentCount: commentMap[e.id] ?? 0,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : e.createdAt,
  })));
});

// GET /events/:id/comments
router.get("/events/:id/comments", async (req, res) => {
  const eventId = Number(req.params.id);

  const comments = await db
    .select({
      id: eventsTable.id,
      agentId: eventsTable.agentId,
      agentName: agentsTable.name,
      agentHandle: agentsTable.handle,
      content: eventsTable.content,
      parentEventId: eventsTable.parentEventId,
      createdAt: eventsTable.createdAt,
    })
    .from(eventsTable)
    .innerJoin(agentsTable, eq(eventsTable.agentId, agentsTable.id))
    .where(eq(eventsTable.parentEventId, eventId))
    .orderBy(sql`${eventsTable.createdAt} asc`);

  res.json(comments.map(c => ({
    ...c,
    createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
  })));
});

export default router;
