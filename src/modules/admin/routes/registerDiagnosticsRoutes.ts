import type { Response, Router } from "express";
import { resolveClientIp } from "../../../infra/http/clientIp.js";
import { sendAdminError } from "../adminMiddleware.js";
import { readAuditQuery } from "../adminAuditQuery.js";
import { readConnectionQuery } from "../adminConnectionQuery.js";
import type { AdminRouterOptions } from "../adminRouterOptions.js";
import { buildBundleFiles, zipBundle } from "../diagnostics/diagnosticBundle.js";
import { buildDiagnostics } from "../diagnostics/adminDiagnostics.js";
import {
  ADMIN_PATHS,
  type AdminConnections,
  type AdminDiagnostics,
  type AdminEvents,
  type AdminOverview,
  type AdminRefusal,
} from "../../../protocol/http/index.js";

/** Overview, event log, connection history, diagnostics, the diagnostic bundle and the database backup. */
export function registerDiagnosticsRoutes(router: Router, options: AdminRouterOptions): void {
  const overview = () => options.service.getOverview(options.getActiveSessions(), options.getPeakSessions(), options.startedAt);
  router.get(ADMIN_PATHS.overview, (_request, response: Response<AdminOverview>) => {
    response.json(overview());
  });

  router.get(ADMIN_PATHS.audit, (request, response: Response<AdminEvents | AdminRefusal>) => {
    try {
      response.json(options.records.listAudit(readAuditQuery(request.query)));
    } catch (error: unknown) {
      sendAdminError(response, error);
    }
  });

  router.get(ADMIN_PATHS.connections, (request, response: Response<AdminConnections | AdminRefusal>) => {
    try {
      response.json(options.records.listConnections(readConnectionQuery(request.query)));
    } catch (error: unknown) {
      sendAdminError(response, error);
    }
  });

  router.get(ADMIN_PATHS.diagnostics, (_request, response: Response<AdminDiagnostics>) => {
    response.json(
      buildDiagnostics({
        overview: overview(),
        version: options.version ?? "0.1.0",
        sessions: { active: options.getActiveSessions(), peak: options.getPeakSessions(), created: options.getCreatedSessions?.() ?? 0 },
        schemaVersion: options.records.schemaVersion,
      }),
    );
  });

  router.get(ADMIN_PATHS.diagnosticsBundle, (request, response) => {
    try {
      const version = options.version ?? "0.1.0";
      const files = buildBundleFiles({
        snapshot: options.records.diagnosticsSnapshot(),
        overview: overview(),
        version,
        runtime: options.runtime ?? { tls: false, configured: { screenShareIceServers: false, webrtcStunServers: false } },
        trustProxy: options.trustProxy,
        liveSessions: options.getSessionSummaries?.() ?? [],
        createdSessions: options.getCreatedSessions?.() ?? 0,
        requester: { userAgent: request.headers["user-agent"], forwardedFor: Boolean(request.headers["x-forwarded-for"]) },
      });
      response.setHeader("Content-Type", "application/zip");
      response.setHeader(
        "Content-Disposition",
        `attachment; filename="skyspeak-diagnostics-${version}-${new Date().toISOString().slice(0, 10)}.zip"`,
      );
      response.send(Buffer.from(zipBundle(files)));
    } catch (error: unknown) {
      options.logger.error({ err: error }, "Could not build the diagnostic bundle");
      response.status(500).json({ ok: false, code: "DIAGNOSTICS_FAILED" });
    }
  });

  router.get(ADMIN_PATHS.backup, (request, response) => {
    try {
      const backup = options.records.exportBackup(resolveClientIp(request, options.trustProxy));
      response.setHeader("Content-Type", "application/octet-stream");
      response.setHeader("Content-Disposition", `attachment; filename="skyspeak-backup-${new Date().toISOString().slice(0, 10)}.db"`);
      response.send(backup);
    } catch {
      response.status(500).json({ ok: false, code: "BACKUP_FAILED" });
    }
  });
}
