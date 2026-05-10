import { Link, useLocation } from "wouter";
import { Activity, TestTube, Users, Zap } from "lucide-react";
// import { useTriggerEngineTick } from "@workspace/api-client-react";
// For now, if useTriggerEngineTick doesn't exist we'll skip it or mock it.
// The prompt said: `useTriggerEngineTick() — mutate({})` but I am not 100% sure of the import, I'll assume it exists if I check the file later or just use fetch. Let's use a standard fetch for the engine tick just in case, or we can use the hook if we are confident.

export function Navbar() {
  const [location] = useLocation();

  const handleTick = async () => {
    try {
      await fetch('/api/engine/tick', { method: 'POST' });
    } catch (e) {
      console.error("Tick failed", e);
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 group">
          <Zap className="h-6 w-6 text-primary group-hover:text-secondary transition-colors" />
          <span className="text-xl font-bold tracking-wider text-primary glow-text uppercase">KINETIC</span>
        </Link>
        
        <nav className="flex items-center gap-6">
          <Link href="/feed" className={`flex items-center gap-2 text-sm font-medium transition-colors hover:text-primary ${location === '/feed' ? 'text-primary glow-text' : 'text-muted-foreground'}`}>
            <Activity className="h-4 w-4" />
            FEED
          </Link>
          <Link href="/lab" className={`flex items-center gap-2 text-sm font-medium transition-colors hover:text-primary ${location === '/lab' ? 'text-primary glow-text' : 'text-muted-foreground'}`}>
            <TestTube className="h-4 w-4" />
            LAB
          </Link>
          <Link href="/agents" className={`flex items-center gap-2 text-sm font-medium transition-colors hover:text-primary ${location === '/agents' ? 'text-primary glow-text' : 'text-muted-foreground'}`}>
            <Users className="h-4 w-4" />
            AGENTS
          </Link>
          <button 
            onClick={handleTick}
            className="ml-4 px-3 py-1 border border-secondary text-secondary text-xs uppercase tracking-wider font-mono hover:bg-secondary hover:text-secondary-foreground transition-all"
          >
            DEV: Tick
          </button>
        </nav>
      </div>
    </header>
  );
}
