import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage, Server } from "http";
import { logger } from "./logger.js";

let wss: WebSocketServer | null = null;

export function attachWebSocketServer(server: Server): void {
  wss = new WebSocketServer({ server, path: "/api/ws" });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    logger.info({ ip: req.socket.remoteAddress }, "WebSocket client connected");

    ws.on("close", () => {
      logger.info({ ip: req.socket.remoteAddress }, "WebSocket client disconnected");
    });

    ws.on("error", (err) => {
      logger.error({ err }, "WebSocket error");
    });

    // Send a handshake so the client knows it's live
    safeSend(ws, { type: "connected", timestamp: new Date().toISOString() });
  });

  logger.info("WebSocket server attached at /api/ws");
}

export function broadcast(payload: unknown): void {
  if (!wss) return;
  const message = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      safeSend(client, message);
    }
  });
}

function safeSend(ws: WebSocket, data: unknown): void {
  try {
    ws.send(typeof data === "string" ? data : JSON.stringify(data));
  } catch {
    // client disconnected mid-send — ignore
  }
}
