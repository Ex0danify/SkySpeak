import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { APP_NAME } from "./shared/brand.js";
import { EnvError, type GatewayEnv, loadEnvFile, readDataDir, readGatewayEnv, readMode } from "./config/env.js";
import { databasePath } from "./config/databasePath.js";
import type { Logger } from "./infra/logging/logger.js";
import type { GatewayDatabase } from "./infra/persistence/database.js";
import type { AdminService, GatewayEvents } from "./modules/admin/index.js";
import type { JoinTicketStore } from "./modules/join/index.js";
import type { IdentityLeaseStore } from "./modules/teamspeak/index.js";
import type { VoiceBridge } from "./modules/voice/index.js";

// Gateway mode and relay mode share this entry point, so everything beyond the configuration is loaded when its mode
// starts: a relay process never loads express, the admin console or the database.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CERT_DIR = path.join(ROOT_DIR, "certs");
const STATIC_DIR = path.join(ROOT_DIR, "web", "dist");
const APP_VERSION = readPackageVersion();
const SHUTDOWN_TIMEOUT_MS = 10_000;
const INVITE_SWEEP_MS = 24 * 60 * 60 * 1000;
const RETENTION_SWEEP_MS = 6 * 60 * 60 * 1000;

interface GatewayState {
  logDir: string;
  logger: Logger;
  database: GatewayDatabase;
  gatewayEvents: GatewayEvents;
  adminService: AdminService;
}

async function main() {
  // A .env next to package.json, see .env.example. Variables from the real environment win over it.
  loadEnvFile(path.join(ROOT_DIR, ".env"));
  const command = process.argv[2];
  if (command !== undefined && (await runCommand(command, process.argv.slice(3)))) return;
  if (readMode() === "relay") {
    await import("./relay.js");
    return;
  }
  await runGateway(readGatewayEnv());
}

/** A command that works on the data directory without starting the gateway. False when `name` is none. */
async function runCommand(name: string, args: string[]): Promise<boolean> {
  const { ADMIN_RESET_COMMAND, runAdminResetCommand } = await import("./transport/cli/adminResetCommand.js");
  if (name !== ADMIN_RESET_COMMAND) return false;
  const { GatewayDatabase } = await import("./infra/persistence/database.js");
  process.exitCode = await runAdminResetCommand(args, path.resolve(ROOT_DIR, readDataDir()), (file) => new GatewayDatabase(file));
  return true;
}

async function runGateway(env: GatewayEnv): Promise<void> {
  const state = await openGateway(env);
  const { logger, database, gatewayEvents } = state;
  const { webServer, adminSessions } = await buildWebServer(env, state);
  await webServer.start();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down");
    // A stuck close must not keep the process alive until the supervisor's SIGKILL.
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SHUTDOWN_TIMEOUT_MS);
    });
    let exitCode = 0;
    try {
      await Promise.race([webServer.stop(), deadline]);
    } catch (error) {
      logger.error({ err: error }, "Shutdown failed");
      exitCode = 1;
    } finally {
      clearTimeout(timer);
    }
    adminSessions.clear();
    gatewayEvents.stopped(signal);
    database.close();
    process.exit(exitCode);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

/** The database, the logger and the admin service, with the housekeeping that has to run before the first request. */
async function openGateway(env: GatewayEnv): Promise<GatewayState> {
  const dataDir = path.resolve(ROOT_DIR, env.dataDir);
  const logDir = path.join(dataDir, "logs");
  const [{ createLogger }, { GatewayDatabase }, { loadOrCreateMasterSecret }, { AdminService, GatewayEvents, parseAdminBootstrap }] =
    await Promise.all([
      import("./infra/logging/logger.js"),
      import("./infra/persistence/database.js"),
      import("./infra/security/masterSecret.js"),
      import("./modules/admin/index.js"),
    ]);
  const logger = createLogger(logDir);
  const database = new GatewayDatabase(databasePath(dataDir));
  // Sessions still open belong to a gateway that is gone, and the logs are trimmed to the retention of the settings.
  database.closeOpenConnections();
  const pruned = database.pruneByRetention();
  logger.setLogRetentionDays(database.getSettings().retention.logs.days);
  const gatewayEvents = new GatewayEvents(database);
  const masterSecret = loadOrCreateMasterSecret(path.join(dataDir, "master.key"));
  const adminService = new AdminService(database, masterSecret, logger, undefined, APP_VERSION, undefined, (retention) =>
    logger.setLogRetentionDays(retention.logs.days),
  );
  // The credentials in .env only matter on a fresh database, so they are not even checked once an account exists.
  adminService.pruneManagedInvites();
  const inviteSweep = setInterval(() => adminService.pruneManagedInvites(), INVITE_SWEEP_MS);
  inviteSweep.unref();
  await adminService.initialize(
    adminService.isInitialized() ? undefined : parseAdminBootstrap({ username: env.adminUsername, password: env.adminPassword }),
  );

  logger.info({ dataDir }, `Starting ${APP_NAME} server`);
  if (pruned.events > 0 || pruned.connections > 0) logger.info(pruned, "Trimmed the event log and the connection history");
  gatewayEvents.started(APP_VERSION);
  const retentionSweep = setInterval(() => database.pruneByRetention(), RETENTION_SWEEP_MS);
  retentionSweep.unref();
  // One stray rejection must not take every live session down. A thrown exception still crashes on purpose.
  process.on("unhandledRejection", (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    logger.error({ err: reason }, "Unhandled promise rejection");
    gatewayEvents.error("process", message);
  });
  return { logDir, logger, database, gatewayEvents, adminService };
}

/** Builds every part with state or a limit, the web server only wires them to routes. */
async function buildWebServer(env: GatewayEnv, state: GatewayState) {
  const { adminService, gatewayEvents, logger } = state;
  const [{ createWebServer }, { JoinRateLimiter, JoinService, JoinTicketStore, ServerPasswordBackoff }, { IdentityMintQueue }, teamspeak] =
    await Promise.all([
      import("./transport/http/httpServer.js"),
      import("./modules/join/index.js"),
      import("./modules/identity/index.js"),
      import("./modules/teamspeak/index.js"),
    ]);
  const joinTickets = new JoinTicketStore();
  const identityLeases = new teamspeak.IdentityLeaseStore();
  const hasCert = existsSync(path.join(CERT_DIR, "cert.pem"));
  const voiceBridge = await buildVoiceBridge(env, state, joinTickets, identityLeases);
  const { adminRouter, adminSessions } = await buildAdminRouter(env, state, voiceBridge, hasCert);

  const webServer = createWebServer({
    host: env.host,
    port: env.port,
    version: APP_VERSION,
    staticDir: STATIC_DIR,
    certDir: hasCert ? CERT_DIR : undefined,
    trustProxy: env.trustProxy,
    voiceBridge,
    policy: adminService,
    joinService: new JoinService(adminService, joinTickets, new ServerPasswordBackoff()),
    joinRateLimit: new JoinRateLimiter(),
    // A limit of its own, so a flood of mints does not drain the join budget and the other way round.
    identityRateLimit: new JoinRateLimiter(),
    identityMintQueue: new IdentityMintQueue(() => adminService.getIdentityMintPolicy()),
    identityLeases,
    adminRouter,
    gatewayEvents,
    logger,
    nextVisitorNumber: () => state.database.nextVisitorNumber(),
    visitorCount: () => state.database.getVisitorCount(),
  });
  return { webServer, adminSessions };
}

async function buildVoiceBridge(
  env: GatewayEnv,
  state: GatewayState,
  joinTickets: JoinTicketStore,
  identityLeases: IdentityLeaseStore,
): Promise<VoiceBridge> {
  const { adminService: policy, database, gatewayEvents, logger } = state;
  const [{ VoiceBridge }, { SessionHistoryRecorder }, { LinkPreviewService }, { normalizeScreenShareIceServers }] = await Promise.all([
    import("./modules/voice/index.js"),
    import("./modules/admin/index.js"),
    import("./modules/linkPreview/index.js"),
    import("./modules/screenShare/index.js"),
  ]);
  const screenShareIceServers = normalizeScreenShareIceServers(env.screenShareIceServers);
  return new VoiceBridge(
    {
      joinTickets,
      identityLeases,
      trustProxy: env.trustProxy,
      webRtc: () => ({ ...policy.getWebRtcAudioOptions(), stunServers: env.webrtcStunServers }),
      screenShareIceServers: () => screenShareIceServers,
      // The public gateway only uses the relay config saved in the admin console. Env vars are for the
      // standalone relay process and must not bring the relay option back after an admin disabled it.
      acceleration: () => policy.getAccelerationRelayOptions(),
      accelerationName: () => policy.getAccelerationRelayName(),
      clientVersion: env.tsClientVersion,
      linkPreviews: new LinkPreviewService({ getLimits: () => policy.getLinkPreviewLimits() }),
      sessionRecorder: new SessionHistoryRecorder(database, gatewayEvents, logger),
    },
    logger.child({ component: "web" }),
  );
}

async function buildAdminRouter(env: GatewayEnv, state: GatewayState, voiceBridge: VoiceBridge, tls: boolean) {
  const { AdminLogin, AdminLoginRateLimiter, AdminRecordsService, AdminSessionStore, createAdminRouter } =
    await import("./modules/admin/index.js");
  const webLogger = state.logger.child({ component: "web" });
  const records = new AdminRecordsService(state.database);
  const adminSessions = new AdminSessionStore(() => records.sessionEpoch());
  const adminRouter = createAdminRouter({
    service: state.adminService,
    records,
    sessions: adminSessions,
    login: new AdminLogin(state.adminService, records, new AdminLoginRateLimiter(), webLogger.child({ component: "admin-api" })),
    logger: webLogger,
    getActiveSessions: () => voiceBridge.getActiveCount(),
    getPeakSessions: () => voiceBridge.getPeakCount(),
    getCreatedSessions: () => voiceBridge.getCreatedCount(),
    getSessionSummaries: () => voiceBridge.getSessionSummaries(),
    terminateSession: (id) => voiceBridge.terminateSession(id),
    version: APP_VERSION,
    runtime: {
      host: env.host,
      port: env.port,
      tls,
      logDir: state.logDir,
      configured: {
        nodeEnv: env.nodeEnv,
        screenShareIceServers: env.screenShareIceServers !== undefined,
        webrtcStunServers: env.webrtcStunServers.length > 0,
      },
    },
    trustProxy: env.trustProxy,
    startedAt: Date.now(),
  });
  return { adminRouter, adminSessions };
}

function readPackageVersion(): string {
  try {
    const packageJson = JSON.parse(readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version?: unknown };
    return typeof packageJson.version === "string" && packageJson.version ? packageJson.version : "0.1.0";
  } catch {
    return "0.1.0";
  }
}

main().catch((err: unknown) => {
  // A bad variable is the operator's to fix: the message says which one, a stack trace would only bury it.
  if (err instanceof EnvError) console.error(`Configuration error: ${err.message}`);
  else console.error("Fatal error:", err);
  process.exit(1);
});
