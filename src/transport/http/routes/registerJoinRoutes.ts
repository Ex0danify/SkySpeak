import express from "express";
import { resolveClientIp } from "../../../infra/http/clientIp.js";
import { isRecord } from "../../../shared/typeGuards.js";
import { API_PATHS, type JoinTicketResponse } from "../../../protocol/http/index.js";
import type { WebServerOptions } from "../webServerOptions.js";
import { checkAdmission } from "./admissionGate.js";

/** `POST /api/join-ticket`: passes the request through the admission gate to the join service and maps its answer. */
export function registerJoinRoutes(app: express.Express, options: WebServerOptions): void {
  const gate = { policy: options.policy, limiter: options.joinRateLimit, trustProxy: options.trustProxy };
  app.post(API_PATHS.joinTicket, async (request, response: express.Response<JoinTicketResponse>) => {
    response.setHeader("Cache-Control", "no-store");
    const refused = checkAdmission(request, gate);
    if (refused) {
      response.status(refused.status).json({ ok: false, code: refused.code });
      return;
    }
    const result = await options.joinService.requestTicket(isRecord(request.body) ? request.body : {}, {
      clientIp: resolveClientIp(request, options.trustProxy),
    });
    if (result.ok) {
      response.status(201).json(result);
      return;
    }
    if (result.retryAfterSeconds !== undefined) response.setHeader("Retry-After", String(result.retryAfterSeconds));
    response.status(result.code === "RATE_LIMITED" ? 429 : 400).json({ ok: false, code: result.code });
  });
}
