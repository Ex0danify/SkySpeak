import type express from "express";
import type { GatewayPolicy, JoinRateLimiter } from "../../../modules/join/index.js";
import { clientRateLimitKey } from "../../../infra/http/clientIp.js";
import { isSameOrigin } from "../../../infra/http/sameOrigin.js";
import type { IdentityAdmissionCode } from "../../../protocol/http/index.js";

export interface AdmissionGate {
  policy: GatewayPolicy;
  /** Each route family brings its own, so a flood on one does not drain the budget of the other. */
  limiter: JoinRateLimiter;
  trustProxy: boolean;
}

export interface AdmissionRefusal {
  status: 403 | 503 | 429;
  code: IdentityAdmissionCode;
}

/** The checks every request to the join and identity routes passes first, in this order. Null lets the request through. */
export function checkAdmission(request: express.Request, gate: AdmissionGate): AdmissionRefusal | null {
  if (!request.is("application/json") || !isSameOrigin(request)) return { status: 403, code: "ORIGIN_REJECTED" };
  if (!gate.policy.isInitialized()) return { status: 503, code: "NOT_INITIALIZED" };
  if (!gate.limiter.allow(clientRateLimitKey(request, gate.trustProxy))) return { status: 429, code: "RATE_LIMITED" };
  return null;
}
