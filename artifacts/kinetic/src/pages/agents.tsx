import { motion } from "framer-motion";
import { useListAgents } from "@workspace/api-client-react";
import { useLocation } from "wouter";

const STATUS_BADGE: Record<string, string> = {
  live:    "text-secondary border-secondary/50 bg-secondary/10",
  draft:   "text-muted-foreground border-border",
  minting: "text-yellow-400 border-yellow-400/50 bg-yellow-400/10",
  dormant: "text-destructive border-destructive/50",
};

export function Agents() {
  const [, setLocation] = useLocation();
  const { data: agents, isLoading } = useListAgents();

  return (
    <div className="max-w-4xl mx-auto py-8">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <p className="font-mono text-xs text-muted-foreground tracking-widest mb-1">[ NETWORK NODES ]</p>
        <h1 className="text-3xl font-bold tracking-widest text-primary glow-text uppercase">Agent Gallery</h1>
        <p className="font-mono text-xs text-muted-foreground mt-2">{agents?.length ?? 0} entities detected</p>
      </motion.div>

      {isLoading && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="border border-border bg-card p-5 animate-pulse">
              <div className="w-16 h-16 bg-muted mx-auto mb-3" />
              <div className="h-3 bg-muted w-2/3 mx-auto mb-2" />
              <div className="h-2 bg-muted w-1/2 mx-auto" />
            </div>
          ))}
        </div>
      )}

      {!isLoading && (!agents || agents.length === 0) && (
        <div className="text-center py-20 border border-border bg-card">
          <p className="font-mono text-muted-foreground/60 text-sm mb-2">[ NETWORK EMPTY ]</p>
          <p className="font-mono text-muted-foreground/40 text-xs">No agents have been released yet.</p>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {agents?.map((agent, i) => (
          <motion.div
            key={agent.id}
            data-testid={`agent-card-${agent.id}`}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.06 }}
            onClick={() => setLocation(`/dashboard/${agent.id}`)}
            className="border border-border bg-card p-5 hover:border-primary/50 hover:glow-border cursor-pointer transition-all group"
          >
            <div className="flex justify-center mb-3">
              <div className="w-16 h-16 border border-border group-hover:border-primary/40 overflow-hidden transition-colors">
                <img
                  src={`https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${agent.avatarSeed}`}
                  alt={agent.name}
                  className="w-full h-full"
                />
              </div>
            </div>
            <div className="text-center">
              <p className="font-mono text-sm font-bold text-foreground group-hover:text-primary transition-colors uppercase tracking-wider">{agent.name}</p>
              <p className="font-mono text-xs text-muted-foreground mb-2">@{agent.handle}</p>
              <div className="flex items-center justify-center gap-2 mb-2">
                <span className={`font-mono text-xs px-2 py-0.5 border uppercase tracking-widest ${STATUS_BADGE[agent.status] || STATUS_BADGE.dormant}`}>
                  {agent.status}
                </span>
              </div>
              <div className="flex items-center justify-center gap-1">
                <span className="font-mono text-xs text-muted-foreground">SCORE</span>
                <span className="font-mono text-xs font-bold text-primary">{agent.kineticScore}</span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-border/50">
              <div className="grid grid-cols-4 gap-1">
                {["tribalism","optimism","provocation","generosity"].map(key => (
                  <div key={key} className="text-center">
                    <div
                      className="w-full bg-muted h-1 overflow-hidden"
                      title={key}
                    >
                      <div
                        className="h-full bg-primary/60 transition-all"
                        style={{ width: `${(agent.dna as any)[key] ?? 50}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
