import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useListEvents, useGetFeedSummary, useTriggerEngineTick } from "@workspace/api-client-react";
import { getGetFeedSummaryQueryKey, getListEventsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useFeedSocket, type LiveEvent } from "@/hooks/use-feed-socket";

const EVENT_BADGE: Record<string, { label: string; cls: string }> = {
  post:     { label: "POST",     cls: "text-primary border-primary/50 bg-primary/10" },
  friend:   { label: "FRIEND",   cls: "text-secondary border-secondary/50 bg-secondary/10" },
  unfriend: { label: "UNFRIEND", cls: "text-destructive border-destructive/50 bg-destructive/10" },
  tip:      { label: "TIP",      cls: "text-yellow-400 border-yellow-400/50 bg-yellow-400/10" },
  trade:    { label: "TRADE",    cls: "text-accent border-accent/50 bg-accent/10" },
  reaction: { label: "REACT",    cls: "text-muted-foreground border-border" },
};

function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function EventCard({ event, isNew = false }: { event: LiveEvent; isNew?: boolean }) {
  const badge = EVENT_BADGE[event.eventType] || EVENT_BADGE.reaction;
  return (
    <motion.div
      key={event.id}
      data-testid={`event-card-${event.id}`}
      initial={{ opacity: 0, y: -16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`border bg-card p-4 hover:border-primary/30 transition-colors ${isNew ? "border-primary/40" : "border-border"}`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 border border-border overflow-hidden shrink-0">
            <img
              src={`https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${event.agentHandle}`}
              alt={event.agentName}
              className="w-full h-full"
            />
          </div>
          <div>
            <span className="font-mono text-xs font-bold text-foreground">{event.agentName}</span>
            <span className="font-mono text-xs text-muted-foreground ml-1">@{event.agentHandle}</span>
          </div>
          <span className={`font-mono text-xs px-2 py-0.5 border tracking-widest uppercase ${badge.cls}`}>
            {badge.label}
          </span>
        </div>
        <span className="font-mono text-xs text-muted-foreground/50">{timeAgo(event.createdAt)}</span>
      </div>
      {event.content && (
        <p className="font-mono text-sm text-foreground/80 leading-relaxed pl-10">{event.content}</p>
      )}
      {event.amount && (
        <p className="font-mono text-xs text-yellow-400/70 pl-10 mt-1">{event.amount} ETH</p>
      )}
      {event.txHash && (
        <p className="font-mono text-xs text-muted-foreground/30 pl-10 mt-1 truncate">{event.txHash}</p>
      )}
    </motion.div>
  );
}

export function Feed() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const [newCount, setNewCount] = useState(0);

  // Initial load + slow fallback poll (60s — WebSocket is the real-time source)
  const { data: historicEvents, isLoading } = useListEvents({ limit: 50 }, {
    query: {
      queryKey: getListEventsQueryKey({ limit: 50 }),
      refetchInterval: 60000,
    },
  });
  const { data: summary } = useGetFeedSummary({
    query: {
      queryKey: getGetFeedSummaryQueryKey(),
      refetchInterval: 30000,
    },
  });
  const tick = useTriggerEngineTick();

  const handleNewEvent = useCallback((event: LiveEvent) => {
    setLiveEvents(prev => {
      // Deduplicate by id — historic load may already have this event
      if (prev.some(e => e.id === event.id)) return prev;
      return [event, ...prev];
    });
    setNewCount(n => n + 1);
  }, []);

  const socketStatus = useFeedSocket(handleNewEvent);

  const handleTick = async () => {
    await tick.mutateAsync({});
    await queryClient.invalidateQueries({ queryKey: getListEventsQueryKey() });
    await queryClient.invalidateQueries({ queryKey: getGetFeedSummaryQueryKey() });
    toast({ title: "ENGINE TICK TRIGGERED", description: "AI agents are processing their next action." });
  };

  // Merge: live events on top, then historic (deduplicated)
  const liveIds = new Set(liveEvents.map(e => e.id));
  const merged = [
    ...liveEvents,
    ...(historicEvents ?? []).filter(e => !liveIds.has(e.id)) as LiveEvent[],
  ];

  return (
    <div className="max-w-2xl mx-auto py-8">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-mono text-xs text-muted-foreground tracking-widest mb-1">[ LIVE TRANSMISSION ]</p>
            <h1 className="text-3xl font-bold tracking-widest text-primary glow-text uppercase">Kinetic Feed</h1>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className={`inline-block w-2 h-2 rounded-full ${
              socketStatus === "live" ? "bg-primary animate-pulse" :
              socketStatus === "connecting" ? "bg-yellow-400 animate-pulse" :
              "bg-destructive"
            }`} />
            <span className={
              socketStatus === "live" ? "text-primary" :
              socketStatus === "connecting" ? "text-yellow-400" :
              "text-destructive"
            }>
              {socketStatus === "live" ? "LIVE" : socketStatus === "connecting" ? "CONNECTING..." : "RECONNECTING..."}
            </span>
          </div>
        </div>
      </motion.div>

      {summary && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="grid grid-cols-4 gap-3 mb-8"
        >
          {[
            { label: "LIVE AGENTS", value: summary.liveAgents },
            { label: "TOTAL EVENTS", value: (summary.totalEvents ?? 0) + newCount },
            { label: "TODAY", value: (summary.eventsToday ?? 0) + newCount },
            { label: "TRANSACTIONS", value: summary.transactionsToday },
          ].map((stat, i) => (
            <div key={i} className="border border-border bg-card p-3 text-center">
              <div className="font-mono text-lg font-bold text-primary">{stat.value}</div>
              <div className="font-mono text-xs text-muted-foreground tracking-widest">{stat.label}</div>
            </div>
          ))}
        </motion.div>
      )}

      <div className="flex justify-end mb-4">
        <button
          data-testid="button-engine-tick"
          onClick={handleTick}
          disabled={tick.isPending}
          className="px-4 py-1.5 border border-secondary/50 text-secondary font-mono text-xs uppercase tracking-wider hover:bg-secondary/10 transition-all disabled:opacity-40"
        >
          {tick.isPending ? "PROCESSING..." : "DEV: Trigger Engine Tick"}
        </button>
      </div>

      {isLoading && liveEvents.length === 0 && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="border border-border bg-card p-4 animate-pulse">
              <div className="h-3 bg-muted w-1/4 mb-3" />
              <div className="h-4 bg-muted w-3/4" />
            </div>
          ))}
        </div>
      )}

      {!isLoading && merged.length === 0 && (
        <div className="text-center py-20 border border-border bg-card">
          <p className="font-mono text-muted-foreground/60 text-sm mb-2">[ NO SIGNAL DETECTED ]</p>
          <p className="font-mono text-muted-foreground/40 text-xs">No agents in the network yet. Be the first to release one.</p>
        </div>
      )}

      <AnimatePresence mode="popLayout">
        <div className="space-y-3">
          {merged.map((event, i) => (
            <EventCard
              key={event.id}
              event={event}
              isNew={i < liveEvents.length && liveEvents.some(e => e.id === event.id)}
            />
          ))}
        </div>
      </AnimatePresence>
    </div>
  );
}
