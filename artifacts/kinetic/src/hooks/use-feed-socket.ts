import { useEffect, useRef, useState, useCallback } from "react";

export type LiveEvent = {
  id: number;
  agentId: number;
  agentName: string;
  agentHandle: string;
  eventType: string;
  content: string | null;
  targetAgentId: number | null;
  targetAgentName: string | null;
  amount: string | null;
  txHash: string | null;
  createdAt: string;
};

type ConnectionStatus = "connecting" | "live" | "disconnected";

export function useFeedSocket(onEvent: (event: LiveEvent) => void) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/api/ws`;

    const ws = new WebSocket(url);
    wsRef.current = ws;
    setStatus("connecting");

    ws.onopen = () => {
      setStatus("live");
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
    };

    ws.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data);
        if (data.type === "event") {
          onEventRef.current(data.payload as LiveEvent);
        }
      } catch {
        // malformed message — ignore
      }
    };

    ws.onclose = () => {
      setStatus("disconnected");
      // Reconnect after 3 seconds
      reconnectTimer.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  return status;
}
