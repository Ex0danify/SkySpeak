import express from "express";
import type { JoinRateLimiter, JoinService } from "../../../modules/join/index.js";
import { resolveClientIp } from "../../../infra/http/clientIp.js";
import { isRecord } from "../../../shared/typeGuards.js";
import type { JoinTicketResponse } from "../../../protocol/http/index.js";
import type { WebServerOptions } from "../webServerOptions.js";
import { checkAdmission } from "./admissionGate.js";

/** `POST /api/join-ticket`: passes the request through the admission gate to the join service and maps its answer. */
export function registerJoinRoutes(app: express.Express, options: WebServerOptions, limiter: JoinRateLimiter, joins: JoinService): void {
  const gate = { policy: options.policy, limiter, trustProxy: options.trustProxy };
  app.post("/api/join-ticket", async (request, response: express.Response<JoinTicketResponse>) => {
    response.setHeader("Cache-Control", "no-store");
    const refused = checkAdmission(request, gate);
    if (refused) {
      response.status(refused.status).json({ ok: false, code: refused.code });
      return;
    }
    const result = await joins.requestTicket(isRecord(request.body) ? request.body : {}, {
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
