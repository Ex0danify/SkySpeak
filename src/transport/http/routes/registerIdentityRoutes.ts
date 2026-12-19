import express from "express";
import { DEFAULT_IDENTITY_MINT_LEVEL, IDENTITY_MINT_LEVEL_MIN } from "../../../config/identityMintConfig.js";
import type { IdentityMintQueue } from "../../../modules/identity/index.js";
import { QueueFullError } from "../../../modules/identity/index.js";
import { readIdentity, resolveVisitorTarget, type JoinRateLimiter } from "../../../modules/join/index.js";
import { leaseKey } from "../../../modules/teamspeak/index.js";
import { isRecord } from "../../../shared/typeGuards.js";
import type {
  HttpRefusal,
  IdentityAdmissionCode,
  IdentityMintEvent,
  IdentityMintRefusal,
  IdentityMintRequest,
  IdentityStatusRequest,
  IdentityStatusResponse,
  IdentityValidateRequest,
  IdentityValidateResponse,
  UntrustedBody,
} from "../../../protocol/http/index.js";
import type { WebServerOptions } from "../webServerOptions.js";
import { checkAdmission } from "./admissionGate.js";

const MINT_BUSY_RETRY_SECONDS = 5;

/**
 * Streams a mint through the queue as server-sent events: `position` while waiting, `minting` once a worker runs,
 * then `identity` or `error`.
 */
async function streamMint(response: express.Response<IdentityMintRefusal>, queue: IdentityMintQueue, level: number): Promise<void> {
  // The depth check runs before the stream commits so a full line still answers with a 429.
  if (!queue.hasCapacity()) {
    response.setHeader("Retry-After", String(MINT_BUSY_RETRY_SECONDS));
    response.status(429).json({ ok: false, code: "MINT_BUSY" });
    return;
  }

  const controller = new AbortController();
  // Fires when the connection drops; `writableEnded` tells a real disconnect from our own end().
  response.on("close", () => {
    if (!response.writableEnded) controller.abort(new Error("client disconnected"));
  });
  response.status(200);
  response.setHeader("Content-Type", "text/event-stream");
  response.setHeader("Connection", "keep-alive");
  response.flushHeaders();
  const send = ({ event, data }: IdentityMintEvent): void => {
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await queue.submit(level, {
      signal: controller.signal,
      onPosition: (ahead) => send({ event: "position", data: { ahead } }),
      onStart: () => send({ event: "minting", data: { level } }),
    });
    send({ event: "identity", data: { identity: result.toString(), level: result.securityLevel(), publicKey: result.publicKeyBase64 } });
  } catch (error) {
    // Headers are already out, so over-depth here can only surface as a stream error event.
    if (!controller.signal.aborted) send({ event: "error", data: { code: error instanceof QueueFullError ? "MINT_BUSY" : "MINT_FAILED" } });
  }
  response.end();
}

/** Mint (`POST /api/identity`) and validate (`POST /api/identity/validate`) a device identity. The browser raises levels itself. */
export function registerIdentityRoutes(
  app: express.Express,
  options: WebServerOptions,
  rateLimiter: JoinRateLimiter,
  queue: IdentityMintQueue,
  isIdentityLeased: (key: string) => boolean,
): void {
  const gate = { policy: options.policy, limiter: rateLimiter, trustProxy: options.trustProxy };
  const admit = (request: express.Request, response: express.Response<HttpRefusal<IdentityAdmissionCode>>): boolean => {
    response.setHeader("Cache-Control", "no-store");
    const refused = checkAdmission(request, gate);
    if (refused) response.status(refused.status).json({ ok: false, code: refused.code });
    return !refused;
  };

  app.post("/api/identity", (request, response: express.Response<IdentityMintRefusal>) => {
    if (!admit(request, response)) return;

    const policy = options.policy.getIdentityMintPolicy();
    const body: UntrustedBody<IdentityMintRequest> = isRecord(request.body) ? request.body : {};
    const explicit = typeof body.level === "number" && Number.isInteger(body.level);
    const level = explicit ? (body.level as number) : Math.min(DEFAULT_IDENTITY_MINT_LEVEL, policy.maxLevel);
    if (explicit && (body.level as number) < IDENTITY_MINT_LEVEL_MIN) {
      response.status(400).json({ ok: false, code: "INVALID_LEVEL" });
      return;
    }
    if (level > policy.maxLevel) {
      response.status(400).json({ ok: false, code: "LEVEL_TOO_HIGH" });
      return;
    }
    void streamMint(response, queue, level);
  });

  app.post("/api/identity/validate", (request, response: express.Response<IdentityValidateResponse>) => {
    if (!admit(request, response)) return;
    const body: UntrustedBody<IdentityValidateRequest> = isRecord(request.body) ? request.body : {};
    const identity = readIdentity(body.identity);
    // The public key is what the browser hashes when it raises the level itself.
    if (identity) response.status(200).json({ ok: true, level: identity.securityLevel(), publicKey: identity.publicKeyBase64 });
    else response.status(400).json({ ok: false, code: "INVALID_IDENTITY" });
  });

  // Best-effort pre-connect hint: is this identity already live on the target in another page? The
  // real guard stays the connect-time lease (4005 IDENTITY_IN_USE); a miss here only skips the warning.
  app.post("/api/identity/status", async (request, response: express.Response<IdentityStatusResponse>) => {
    if (!admit(request, response)) return;
    const body: UntrustedBody<IdentityStatusRequest> = isRecord(request.body) ? request.body : {};
    const identity = readIdentity(body.identity);
    if (!identity) {
      response.status(400).json({ ok: false, code: "INVALID_IDENTITY" });
      return;
    }
    let target;
    try {
      target = (await resolveVisitorTarget(options.policy, body)).target;
    } catch {
      // An unresolvable or disallowed target cannot hold a lease we would recognise.
      response.status(200).json({ ok: true, inUse: false });
      return;
    }
    response.status(200).json({ ok: true, inUse: isIdentityLeased(leaseKey(target, identity)) });
  });
}
