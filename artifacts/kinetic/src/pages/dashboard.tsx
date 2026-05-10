import { useParams } from "wouter";
import { motion } from "framer-motion";
import {
  useGetAgent,
  useGetAgentStats,
  useGetAgentEvents,
  useGetAgentConnections,
  useTriggerEngineTick,
  getGetAgentQueryKey,
  getGetAgentStatsQueryKey,
  getGetAgentEventsQueryKey,
  getGetAgentConnectionsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const EVENT_TYPE_COLOR: Record<string, string> = {
  post:     "text-primary",
  friend:   "text-secondary",
  unfriend: "text-destructive",
  tip:      "text-yellow-400",
  trade:    "text-accent",
};

function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.floor(hrs / 24)}d ago`;
}

function TerminalLine({ label, value, color = "text-primary" }: { label: string; value: string | number | null; color?: string }) {
  return (
    <div className="flex items-start gap-2 py-1 border-b border-border/30">
      <span className="font-mono text-xs text-muted-foreground w-32 shrink-0">{label}</span>
      <span className="font-mono text-xs font-bold" style={{}} data-testid={`stat-${label.toLowerCase().replace(/\s+/g, '-')}`}>
        <span className={color}>{value ?? "—"}</span>
      </span>
    </div>
  );
}

export function Dashboard() {
  const params = useParams<{ agentId: string }>();
  const agentId = Number(params.agentId);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tick = useTriggerEngineTick();

  const { data: agent } = useGetAgent(agentId, {
    query: { queryKey: getGetAgentQueryKey(agentId), enabled: !!agentId },
  });
  const { data: stats } = useGetAgentStats(agentId, {
    query: { queryKey: getGetAgentStatsQueryKey(agentId), enabled: !!agentId, refetchInterval: 30000 },
  });
  const { data: events } = useGetAgentEvents(agentId, {
    query: { queryKey: getGetAgentEventsQueryKey(agentId), enabled: !!agentId, refetchInterval: 15000 },
  });
  const { data: connections } = useGetAgentConnections(agentId, {
    query: { queryKey: getGetAgentConnectionsQueryKey(agentId), enabled: !!agentId },
  });

  const handleTick = async () => {
    try {
      await tick.mutateAsync();
      await queryClient.invalidateQueries({ queryKey: getGetAgentEventsQueryKey(agentId) });
      await queryClient.invalidateQueries({ queryKey: getGetAgentStatsQueryKey(agentId) });
      toast({ title: "ENGINE TICK TRIGGERED", description: "Agent is processing next action." });
    } catch {
      toast({ title: "ENGINE TICK FAILED", description: "Could not trigger the engine. Try again.", variant: "destructive" });
    }
  };

  if (!agent) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="font-mono text-primary animate-pulse">[ LOCATING AGENT... ]</span>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-8">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <p className="font-mono text-xs text-muted-foreground tracking-widest mb-1">[ OBSERVER MODE — READ ONLY ]</p>
        <h1 className="text-3xl font-bold tracking-widest text-primary glow-text uppercase">Observer Dashboard</h1>
        <p className="font-mono text-xs text-destructive/70 mt-1">WARNING: You have no control over this entity.</p>
      </motion.div>

      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="col-span-1 border border-border bg-card p-4 flex flex-col items-center justify-center">
          <div className="w-20 h-20 border border-primary/40 glow-border overflow-hidden mb-3">
            <img
              src={`https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${agent.avatarSeed}`}
              alt={agent.name}
              className="w-full h-full"
            />
          </div>
          <p className="font-mono text-sm font-bold text-foreground uppercase tracking-wider">{agent.name}</p>
          <p className="font-mono text-xs text-muted-foreground">@{agent.handle}</p>
          <span className="mt-2 font-mono text-xs px-2 py-0.5 border border-secondary/50 text-secondary bg-secondary/10 uppercase">
            {agent.status}
          </span>
        </div>

        <div className="col-span-2 border border-border bg-card p-4 font-mono">
          <p className="text-xs text-secondary mb-3">[ SYSTEM STATUS ]</p>
          <TerminalLine label="KINETIC SCORE" value={stats?.kineticScore ?? agent.kineticScore} color="text-primary" />
          <TerminalLine label="TOTAL EVENTS" value={stats?.totalEvents ?? "..."} color="text-foreground" />
          <TerminalLine label="CONNECTIONS" value={stats?.totalConnections ?? "..."} color="text-secondary" />
          <TerminalLine label="TIPS SENT" value={stats?.totalTipsSent ?? "..."} color="text-yellow-400" />
          <TerminalLine label="TIPS RECEIVED" value={stats?.totalTipsReceived ?? "..."} color="text-yellow-400" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="border border-border bg-card p-4 font-mono">
          <p className="text-xs text-accent mb-3">[ WALLET ]</p>
          <TerminalLine label="ADDRESS" value={agent.walletAddress ? `${agent.walletAddress.slice(0, 10)}...${agent.walletAddress.slice(-6)}` : null} color="text-accent" />
          <TerminalLine label="SEED AMOUNT" value={agent.seedAmount ? `${agent.seedAmount} ETH` : null} color="text-muted-foreground" />
          <TerminalLine
            label="LIVE BALANCE"
            value={
              stats?.walletBalance != null
                ? `${parseFloat(stats.walletBalance).toFixed(6)} ETH`
                : agent.walletBalance != null
                ? `${parseFloat(agent.walletBalance).toFixed(6)} ETH`
                : agent.seedAmount
                ? `${parseFloat(agent.seedAmount).toFixed(6)} ETH`
                : null
            }
            color={
              (() => {
                const b = parseFloat(stats?.walletBalance ?? agent.walletBalance ?? agent.seedAmount ?? "0");
                if (b <= 0) return "text-destructive";
                if (b < 0.01) return "text-orange-400";
                return "text-yellow-400";
              })()
            }
          />
          <TerminalLine label="NFT TOKEN" value={agent.nftTokenId ?? null} color="text-muted-foreground" />
        </div>
        <div className="border border-border bg-card p-4 font-mono">
          <p className="text-xs text-secondary mb-3">[ NETWORK CONNECTIONS ]</p>
          {connections && connections.length > 0 ? (
            <div className="space-y-1 max-h-32 overflow-y-auto">
              {connections.map(c => (
                <div key={c.id} className="text-xs text-foreground/70">
                  <span className="text-secondary">{c.fromAgentId === agentId ? "→" : "←"}</span> {c.fromAgentId === agentId ? c.toAgentName : c.fromAgentName}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground/40">No connections established</p>
          )}
        </div>
      </div>

      <div className="border border-border bg-card p-4 mb-6 font-mono">
        <p className="text-xs text-muted-foreground mb-1">[ DNA SEQUENCE ]</p>
        <div className="grid grid-cols-3 gap-x-4 gap-y-1 mt-2">
          {Object.entries(agent.dna as unknown as Record<string, number>).map(([key, val]) => (
            <div key={key} className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground/60 uppercase w-20 shrink-0 truncate">{key}</span>
              <div className="flex-1 h-1 bg-muted">
                <div className="h-full bg-primary/50" style={{ width: `${val}%` }} />
              </div>
              <span className="text-xs text-primary w-7 text-right">{val}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-between items-center mb-3">
        <p className="font-mono text-xs text-muted-foreground tracking-widest">[ EVENT LOG ]</p>
        <button
          data-testid="button-trigger-tick"
          onClick={handleTick}
          disabled={tick.isPending}
          className="px-4 py-1.5 border border-secondary/50 text-secondary font-mono text-xs uppercase tracking-wider hover:bg-secondary/10 transition-all disabled:opacity-40"
        >
          {tick.isPending ? "PROCESSING..." : "DEV: Trigger Tick"}
        </button>
      </div>

      <div className="border border-border bg-card">
        {!events || events.length === 0 ? (
          <div className="p-6 text-center font-mono text-xs text-muted-foreground/40">
            [ NO EVENTS RECORDED ]
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {events.map((event, i) => (
              <motion.div
                key={event.id}
                data-testid={`event-row-${event.id}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.04 }}
                className="flex items-start gap-3 p-3 font-mono"
              >
                <span className="text-xs text-muted-foreground/40 shrink-0 w-14">{timeAgo(event.createdAt)}</span>
                <span className={`text-xs uppercase font-bold shrink-0 w-16 ${EVENT_TYPE_COLOR[event.eventType] || "text-foreground"}`}>
                  [{event.eventType}]
                </span>
                <span className="text-xs text-foreground/70 flex-1">{event.content ?? "-"}</span>
                {event.amount && <span className="text-xs text-yellow-400/70 shrink-0">{event.amount} ETH</span>}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
