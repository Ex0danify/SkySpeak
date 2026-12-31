import { WebSocket } from "ws";
import type { ServerFrame } from "../../../protocol/index.js";

export function sendFrame(ws: WebSocket, frame: ServerFrame): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
}
