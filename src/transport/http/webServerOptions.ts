import type { AdminRecordsService, AdminService, BundleConfigured, GatewayEvents } from "../../modules/admin/index.js";
import type { GatewayPolicy } from "../../modules/join/index.js";
import type { VoiceBridgeOptions } from "../../modules/voice/index.js";
import type { Logger } from "../../infra/logging/logger.js";

export interface WebServerOptions {
  /** The address to listen on, undefined for all interfaces. */
  host?: string;
  port: number;
  version?: string;
  staticDir?: string;
  certDir?: string; // path to cert.pem + key.pem for HTTPS
  /** Where the gateway log is written, the diagnostic bundle reads its tail from there. */
  logDir?: string;
  /** A reverse proxy sits in front, so forwarded headers name the peer. */
  trustProxy: boolean;
  /** Which optional settings are made, for the diagnostic bundle. */
  configured: BundleConfigured;
  voiceBridgeOptions: Omit<VoiceBridgeOptions, "trustProxy">;
  /** What the join, identity and public routes read. The admin console is one implementation of it. */
  policy: GatewayPolicy;
  /** Only the admin router needs the concrete service, the other routes go through the policy. */
  adminService: AdminService;
  /** The history the admin console shows and the audit entries of its sign-in and session actions. */
  adminRecords: AdminRecordsService;
  logger: Logger;
  gatewayEvents?: GatewayEvents;
  nextVisitorNumber?: () => number;
  visitorCount?: () => number;
}
