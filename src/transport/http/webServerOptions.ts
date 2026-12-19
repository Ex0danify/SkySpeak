import type { Router } from "express";
import type { GatewayEvents } from "../../modules/admin/index.js";
import type { GatewayPolicy, JoinRateLimit, JoinService } from "../../modules/join/index.js";
import type { IdentityMintQueue } from "../../modules/identity/index.js";
import type { IdentityLeaseStore } from "../../modules/teamspeak/index.js";
import type { VoiceBridge } from "../../modules/voice/index.js";
import type { Logger } from "../../infra/logging/logger.js";

/** The server only wires routes: everything with state is built by the caller and handed in. */
export interface WebServerOptions {
  /** The address to listen on, undefined for all interfaces. */
  host?: string;
  port: number;
  version?: string;
  staticDir?: string;
  certDir?: string; // path to cert.pem + key.pem for HTTPS
  /** A reverse proxy sits in front, so forwarded headers name the peer. */
  trustProxy: boolean;
  /** Attached to the server and shut down with it. */
  voiceBridge: VoiceBridge;
  /** What the join, identity and public routes read. The admin console is one implementation of it. */
  policy: GatewayPolicy;
  joinService: JoinService;
  /** The identity routes have a limit of their own, so a mint flood does not drain the join budget and vice versa. */
  joinRateLimit: JoinRateLimit;
  identityRateLimit: JoinRateLimit;
  identityMintQueue: IdentityMintQueue;
  identityLeases: Pick<IdentityLeaseStore, "isLeased">;
  /** Mounted at `/api/admin`. */
  adminRouter: Router;
  logger: Logger;
  gatewayEvents?: GatewayEvents;
  nextVisitorNumber?: () => number;
  visitorCount?: () => number;
}
