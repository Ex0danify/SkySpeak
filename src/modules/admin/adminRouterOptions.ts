import type { Logger } from "../../infra/logging/logger.js";
import type { AdminLogin } from "./adminLogin.js";
import type { AdminRecordsService } from "./adminRecordsService.js";
import type { AdminService } from "./adminService.js";
import type { AdminLoginSessionStore } from "./adminSession.js";
import type { AdminSessionSummary } from "../voice/index.js";
import type { BundleRuntime } from "./diagnostics/diagnosticBundle.js";

export interface AdminRouterOptions {
  service: AdminService;
  records: AdminRecordsService;
  sessions: AdminLoginSessionStore;
  /** The sign-in rules and their limiter, built by the caller so a test can bring its own. */
  login: AdminLogin;
  logger: Logger;
  getActiveSessions(): number;
  getPeakSessions(): number;
  getCreatedSessions?: () => number;
  getSessionSummaries?: () => AdminSessionSummary[];
  terminateSession?: (id: string) => Promise<boolean>;
  version?: string;
  runtime?: BundleRuntime;
  /** A reverse proxy sits in front, so forwarded headers name the peer. */
  trustProxy: boolean;
  startedAt: number;
}
