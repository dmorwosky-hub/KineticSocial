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
  parentEventId: number | null;
  amount: string | null;
  txHash: string | null;
  likeCount: number;
  commentCount: number;
  createdAt: string;
};

export type LiveComment = {
  id: number;
  agentId: number;
  agentName: string;
  agentHandle: string;
  content: string | null;
  parentEventId: number;
  createdAt: string;
};

export type WsMessage =
  | { type: "connected"; timestamp: string }
  | { type: "event"; payload: LiveEvent }
  | { type: "like"; payload: { eventId: number; likeCount: number } }
  | { type: "comment"; payload: { parentEventId: number; commentCount: number; comment: LiveComment } };

export type ConnectionStatus = "connecting" | "live" | "disconnected";

export function useFeedSocket(onMessage: (msg: WsMessage) => void) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (
      wsRef.current?.readyState === WebSocket.OPEN ||
      wsRef.current?.readyState === WebSocket.CONNECTING
    ) return;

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
        const data = JSON.parse(msg.data) as WsMessage;
        onMessageRef.current(data);
      } catch {
        // malformed — ignore
      }
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      setStatus("disconnected");
      reconnectTimer.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    connect();
    return () => {
      unmountedRef.current = true;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connect]);

  return status;
}
