import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { WebSocket } from "ws";
import type { JoinTicketPayload } from "../../join/index.js";
import type { ConfiguredAccelerationRelay } from "../../relay/index.js";
import { resolveClientIp } from "../../../infra/http/clientIp.js";
import { readUserAgent, resolveWebRtcPublicHost } from "../session/voiceRequestInfo.js";
import { GATEWAY_CLOSE, PROTOCOL_VERSION } from "../../../protocol/index.js";

export interface JoinRequestDeps {
  trustProxy: boolean;
  resolveConnection(url: URL): JoinTicketPayload | null;
  getAccelerationOptions(relayId?: string): ConfiguredAccelerationRelay | undefined;
}

/** What one browser asked for, with its ticket already spent. */
export interface JoinRequest {
  entryId: string;
  connection: JoinTicketPayload;
  acceleration: ConfiguredAccelerationRelay | undefined;
  clientIp: string;
  webrtcPublicHost: string | undefined;
  userAgent: string | undefined;
}

/** Reads the upgrade request and its join ticket, or closes the socket and returns null. */
export function readJoinRequest(deps: JoinRequestDeps, ws: WebSocket, req: IncomingMessage): JoinRequest | null {
  const url = new URL(req.url ?? "/", `https://${req.headers.host ?? "localhost"}`);
  // Before the ticket is spent and before TeamSpeak sees a client that would leave again on reload.
  if (url.searchParams.get("protocol") !== PROTOCOL_VERSION) {
    ws.close(GATEWAY_CLOSE.PROTOCOL_MISMATCH, "PROTOCOL_MISMATCH");
    return null;
  }
  const connection = deps.resolveConnection(url);
  if (!connection) {
    ws.close(GATEWAY_CLOSE.JOIN_TICKET_REQUIRED, "JOIN_TICKET_REQUIRED");
    return null;
  }
  // The join already checked that a relay exists. This looks it up again for its host and token, and because the
  // admin may have removed or disabled it since the ticket was issued.
  const acceleration = connection.accelerated ? deps.getAccelerationOptions(connection.accelerationRelayId) : undefined;
  if (connection.accelerated && !acceleration) {
    ws.close(GATEWAY_CLOSE.ACCELERATION_UNAVAILABLE, "ACCELERATION_UNAVAILABLE");
    return null;
  }
  return {
    connection,
    acceleration,
    clientIp: resolveClientIp(req, deps.trustProxy),
    webrtcPublicHost: resolveWebRtcPublicHost(req, deps.trustProxy),
    userAgent: readUserAgent(req),
    entryId: `w-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`,
  };
}
