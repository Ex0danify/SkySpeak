import { IdentityLeaseStore } from "../../src/modules/teamspeak/index.js";
import {
  AdminLogin,
  AdminLoginRateLimiter,
  AdminSessionStore,
  type AdminRecordsService,
  type AdminService,
  type GatewayEvents,
  SessionHistoryRecorder,
  createAdminRouter,
} from "../../src/modules/admin/index.js";
import {
  JoinRateLimiter,
  JoinService,
  ServerPasswordBackoff,
  type JoinRateLimit,
  type JoinTicketStore,
  type PasswordBackoff,
} from "../../src/modules/join/index.js";
import { IdentityMintQueue } from "../../src/modules/identity/index.js";
import { VoiceBridge, type VoiceBridgeOptions } from "../../src/modules/voice/index.js";
import type { GatewayDatabase } from "../../src/infra/persistence/database.js";
import type { WebServerOptions } from "../../src/transport/http/webServerOptions.js";
import type { StubLogger } from "./adminService.js";

export interface GatewayParts {
  adminService: AdminService;
  adminRecords: AdminRecordsService;
  database: GatewayDatabase;
  gatewayEvents: GatewayEvents;
  logger: StubLogger;
  joinTickets: JoinTicketStore;
  staticDir?: string;
  createClient?: VoiceBridgeOptions["createClient"];
  /** Overrides for what the bridge gets, on top of the defaults that match `src/index.ts`. */
  voiceBridgeOptions?: Omit<VoiceBridgeOptions, "joinTickets" | "identityLeases" | "createClient" | "trustProxy">;
  /** Replaces the per-peer limit of the join routes, which a test of many joins from one address has to lift. */
  joinRateLimit?: JoinRateLimit;
  /** Replaces the wait after a wrong server password. */
  passwordBackoff?: PasswordBackoff;
}

/** Builds the parts of the web server the way `src/index.ts` does, so a test can swap one of them. */
export function webServerOptionsFor(parts: GatewayParts): { options: WebServerOptions; adminSessions: AdminSessionStore } {
  const { adminService, adminRecords, database, gatewayEvents, logger, joinTickets } = parts;
  const webLogger = logger.child({ component: "web" });
  const identityLeases = new IdentityLeaseStore();
  const voiceBridge = new VoiceBridge(
    {
      webRtc: () => adminService.getWebRtcAudioOptions(),
      screenShareIceServers: () => [],
      acceleration: () => adminService.getAccelerationRelayOptions(),
      accelerationName: () => adminService.getAccelerationRelayName(),
      sessionRecorder: new SessionHistoryRecorder(database, gatewayEvents, logger),
      ...parts.voiceBridgeOptions,
      joinTickets,
      identityLeases,
      createClient: parts.createClient,
      trustProxy: false,
    },
    webLogger,
  );
  const adminSessions = new AdminSessionStore(() => adminRecords.sessionEpoch());
  const adminRouter = createAdminRouter({
    service: adminService,
    records: adminRecords,
    sessions: adminSessions,
    login: new AdminLogin(adminService, adminRecords, new AdminLoginRateLimiter(), webLogger.child({ component: "admin-api" })),
    logger: webLogger,
    getActiveSessions: () => voiceBridge.getActiveCount(),
    getPeakSessions: () => voiceBridge.getPeakCount(),
    getCreatedSessions: () => voiceBridge.getCreatedCount(),
    getSessionSummaries: () => voiceBridge.getSessionSummaries(),
    terminateSession: (id) => voiceBridge.terminateSession(id),
    version: "9.9.9",
    runtime: {
      host: undefined,
      port: 0,
      tls: false,
      logDir: undefined,
      configured: { screenShareIceServers: false, webrtcStunServers: false },
    },
    trustProxy: false,
    startedAt: Date.now(),
  });
  const options: WebServerOptions = {
    port: 0,
    version: "9.9.9",
    staticDir: parts.staticDir,
    trustProxy: false,
    voiceBridge,
    policy: adminService,
    joinService: new JoinService(adminService, joinTickets, parts.passwordBackoff ?? new ServerPasswordBackoff()),
    joinRateLimit: parts.joinRateLimit ?? new JoinRateLimiter(),
    identityRateLimit: parts.joinRateLimit ?? new JoinRateLimiter(),
    identityMintQueue: new IdentityMintQueue(() => adminService.getIdentityMintPolicy()),
    identityLeases,
    adminRouter,
    gatewayEvents,
    logger,
    nextVisitorNumber: () => database.nextVisitorNumber(),
    visitorCount: () => database.getVisitorCount(),
  };
  return { options, adminSessions };
}
