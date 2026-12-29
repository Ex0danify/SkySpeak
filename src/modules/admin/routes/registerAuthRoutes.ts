import type { Response, Router } from "express";
import {
  ADMIN_PATHS,
  type AdminDone,
  type AdminLoginRequest,
  type AdminLoginResponse,
  type AdminPasswordChangeRequest,
  type AdminPasswordChangeResponse,
  type AdminLoginSessionState,
  type AdminStatus,
} from "../../../protocol/http/index.js";
import { clientRateLimitKey, isHttpsRequest, resolveClientIp } from "../../../infra/http/clientIp.js";
import { requireCsrf, requireSameOrigin, sendAdminError } from "../adminMiddleware.js";
import { asRecord, readOptionalString, readString } from "../adminRequestParsing.js";
import type { AdminRouterOptions } from "../adminRouterOptions.js";

/** The routes reachable without a session: status, session, login, change-password, logout. */
export function registerAuthRoutes(router: Router, options: AdminRouterOptions): void {
  const { login } = options;
  router.get(ADMIN_PATHS.status, (_request, response: Response<AdminStatus>) => {
    response.json({ initialized: options.service.isInitialized() });
  });

  router.get(ADMIN_PATHS.session, (request, response: Response<AdminLoginSessionState>) => {
    const session = options.sessions.get(request);
    response.json({
      initialized: options.service.isInitialized(),
      authenticated: Boolean(session),
      mustChangePassword: Boolean(session) && options.service.isPasswordChangeRequired(),
      ...(session ? { csrfToken: session.csrfToken, expiresAt: session.expiresAt } : {}),
    });
  });

  router.post(ADMIN_PATHS.login, requireSameOrigin, async (request, response: Response<AdminLoginResponse>) => {
    const peer = clientRateLimitKey(request, options.trustProxy);
    const refusal = login.refusal(peer);
    if (refusal?.code === "NOT_INITIALIZED") {
      response.status(409).json({ ok: false, code: "NOT_INITIALIZED" });
      return;
    }
    if (refusal) {
      response.setHeader("Retry-After", String(Math.ceil(refusal.retryAfterMs / 1000)));
      response.status(429).json({ ok: false, code: "RATE_LIMITED", retryAfterMs: refusal.retryAfterMs });
      return;
    }
    const body = asRecord<AdminLoginRequest>(request.body);
    const username = readString(body, "username", 64).trim();
    const password = readOptionalString(body, "password", 1024);
    if (!(await login.verify(peer, username, password, resolveClientIp(request, options.trustProxy)))) {
      response.status(401).json({ ok: false, code: "INVALID_PASSWORD" });
      return;
    }
    const session = options.sessions.create(response, isHttpsRequest(request, options.trustProxy));
    response.json({
      ok: true,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      mustChangePassword: options.service.isPasswordChangeRequired(),
    });
  });

  router.post(
    ADMIN_PATHS.changePassword,
    requireSameOrigin,
    requireCsrf(options.sessions),
    async (request, response: Response<AdminPasswordChangeResponse>) => {
      try {
        const body = asRecord<AdminPasswordChangeRequest>(request.body);
        await options.service.changePassword(readString(body, "newPassword", 1024), resolveClientIp(request, options.trustProxy));
        options.sessions.retainOnly(request);
        response.json({ ok: true, mustChangePassword: false });
      } catch (error: unknown) {
        sendAdminError(response, error);
      }
    },
  );

  router.post(ADMIN_PATHS.logout, requireSameOrigin, requireCsrf(options.sessions), (request, response: Response<AdminDone>) => {
    options.sessions.destroy(request, response, isHttpsRequest(request, options.trustProxy));
    options.records.recordLogout(resolveClientIp(request, options.trustProxy));
    response.json({ ok: true });
  });
}
