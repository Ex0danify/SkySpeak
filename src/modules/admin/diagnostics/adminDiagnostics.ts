import { MAX_ACTIVE_SESSIONS } from "../../../shared/constants.js";
import type { AdminDiagnostics, AdminOverview } from "../../../protocol/http/index.js";

export interface DiagnosticsInput {
  overview: AdminOverview;
  version: string;
  sessions: { active: number; peak: number; created: number };
  schemaVersion: number;
  now?: Date;
}

/** The numbers the console shows on its diagnostics page. */
export function buildDiagnostics(input: DiagnosticsInput): AdminDiagnostics {
  const { overview } = input;
  return {
    generatedAt: (input.now ?? new Date()).toISOString(),
    gateway: {
      version: input.version,
      uptimeSeconds: overview.gateway.uptimeSeconds,
      node: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    sessions: { ...input.sessions, limit: MAX_ACTIVE_SESSIONS },
    servers: overview.servers,
    database: { schemaVersion: input.schemaVersion },
  };
}
