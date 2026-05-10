import { Link, useLocation } from "wouter";
import { Activity, TestTube, Users, Zap } from "lucide-react";

export function Navbar() {
  const [location] = useLocation();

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
        </nav>
      </div>
    </header>
  );
}
