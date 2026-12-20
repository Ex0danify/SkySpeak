import type { Response, Router } from "express";
import { ADMIN_PATHS, type AdminDone, type AdminLiveSessions } from "../../../protocol/http/index.js";
import { resolveClientIp } from "../../../infra/http/clientIp.js";
import { requireCsrf, requireSameOrigin } from "../adminMiddleware.js";
import type { AdminRouterOptions } from "../adminRouterOptions.js";

/** Live voice sessions (list, terminate). */
export function registerSessionRoutes(router: Router, options: AdminRouterOptions): void {
  router.get(ADMIN_PATHS.sessions, (_request, response: Response<AdminLiveSessions>) => {
    response.json({ sessions: options.getSessionSummaries?.() ?? [] });
  });

  router.post(
    ADMIN_PATHS.sessionTerminate,
    requireSameOrigin,
    requireCsrf(options.sessions),
    async (request, response: Response<AdminDone>) => {
      const id = typeof request.params.id === "string" ? request.params.id : "";
      const session = options.getSessionSummaries?.().find((candidate) => candidate.id === id);
      if (!options.terminateSession || !id || !(await options.terminateSession(id))) {
        response.status(404).json({ ok: false, code: "SESSION_NOT_FOUND" });
        return;
      }
      options.records.recordSessionTerminated({
        id,
        nickname: session?.nickname,
        target: session?.target,
        ip: resolveClientIp(request, options.trustProxy),
      });
      response.json({ ok: true });
    },
  );
}
