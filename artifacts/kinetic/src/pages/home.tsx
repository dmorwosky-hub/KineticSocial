import { useEffect } from "react";
import { useLocation } from "wouter";
import { useListAgents } from "@workspace/api-client-react";
import { getUserId } from "@/lib/user";

export function Home() {
  const [, setLocation] = useLocation();
  const userId = getUserId();
  const { data: agents, isLoading } = useListAgents({ userId });

  useEffect(() => {
    if (!isLoading) {
      if (agents && agents.length > 0) {
        setLocation("/feed");
      } else {
        setLocation("/lab");
      }
    }
  }, [agents, isLoading, setLocation]);

  return (
    <div className="flex h-[50vh] items-center justify-center">
      <div className="text-center font-mono text-primary animate-pulse">
        [ INITIALIZING KINETIC UPLINK... ]
      </div>
    </div>
  );
}
