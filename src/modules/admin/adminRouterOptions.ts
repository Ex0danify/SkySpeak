import type { Logger } from "../../infra/logging/logger.js";
import type { AdminRecordsService } from "./adminRecordsService.js";
import type { AdminService } from "./adminService.js";
import type { AdminSessionStore } from "./adminSession.js";
import type { AdminSessionSummary } from "../voice/index.js";
import type { BundleRuntime } from "./diagnostics/diagnosticBundle.js";

export interface AdminRouterOptions {
  service: AdminService;
  records: AdminRecordsService;
  sessions: AdminSessionStore;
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
