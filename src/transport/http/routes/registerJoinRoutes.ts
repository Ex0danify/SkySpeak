import express from "express";
import type { JoinRateLimiter, ServerPasswordBackoff } from "../../../modules/join/index.js";
import { identityFromString } from "../../../modules/teamspeak/index.js";
import { isRecord } from "../../../shared/typeGuards.js";
import { clientRateLimitKey, resolveClientIp } from "../../../shared/http/clientIp.js";
import { isSameOrigin } from "../../../shared/http/sameOrigin.js";
import { teamSpeakTargetKey } from "../../../shared/teamSpeakTarget.js";
import { MAX_IDENTITY_LENGTH, MAX_NICKNAME_LENGTH, type JoinTicketErrorCode } from "../../../protocol/index.js";
import type { JoinTicketRequest, JoinTicketResponse, UntrustedBody } from "../../../protocol/http/index.js";
import type { WebServerOptions } from "../webServerOptions.js";
import { resolveAccelerationOptions } from "./accelerationOptions.js";
import { resolveVisitorTarget } from "./visitorTarget.js";

function refuse(response: express.Response<JoinTicketResponse>, status: number, code: JoinTicketErrorCode): void {
  response.status(status).json({ ok: false, code });
}

/** `POST /api/join-ticket`: validates the request, applies the access policy and issues a ticket. */
export function registerJoinRoutes(
  app: express.Express,
  options: WebServerOptions,
  joinRateLimiter: JoinRateLimiter,
  passwordBackoff: ServerPasswordBackoff,
): void {
  app.post("/api/join-ticket", async (request, response: express.Response<JoinTicketResponse>) => {
    response.setHeader("Cache-Control", "no-store");
    if (!request.is("application/json") || !isSameOrigin(request)) {
      refuse(response, 403, "ORIGIN_REJECTED");
      return;
    }
    if (!options.adminService.isInitialized()) {
      refuse(response, 503, "NOT_INITIALIZED");
      return;
    }
    if (!joinRateLimiter.allow(clientRateLimitKey(request, options.trustProxy))) {
      refuse(response, 429, "RATE_LIMITED");
      return;
    }
    const body: UntrustedBody<JoinTicketRequest> = isRecord(request.body) ? request.body : {};
    const nickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, MAX_NICKNAME_LENGTH) : "";
    const requestedChannel = typeof body.channel === "string" ? body.channel.trim().slice(0, 100) : "";
    const inviteToken = typeof body.invite === "string" ? body.invite.trim().slice(0, 128) : "";
    const requestedIdentity = typeof body.identity === "string" && body.identity.length <= MAX_IDENTITY_LENGTH ? body.identity : "";
    let identity: string | undefined;
    if (requestedIdentity) {
      try {
        identityFromString(requestedIdentity);
        identity = requestedIdentity;
      } catch {
        // A stale/corrupt local identity must not block a normal ephemeral join.
      }
    }
    if (!nickname) {
      refuse(response, 400, "INVALID_NICKNAME");
      return;
    }

    // Everything that can refuse the request comes before the invite is used up.
    const requestedRelayId = typeof body.accelerationRelayId === "string" ? body.accelerationRelayId.trim().slice(0, 110) : "";
    const accelerationRequested = body.accelerated === true || Boolean(requestedRelayId);
    const acceleration = resolveAccelerationOptions(options.voiceBridgeOptions.acceleration);
    if (accelerationRequested && acceleration.length === 0) {
      refuse(response, 400, "ACCELERATION_UNAVAILABLE");
      return;
    }
    if (requestedRelayId && !acceleration.some((relay) => relay.id === requestedRelayId)) {
      refuse(response, 400, "ACCELERATION_UNAVAILABLE");
      return;
    }

    const managedInvite = inviteToken
      ? options.adminService.consumeManagedInvite(inviteToken, resolveClientIp(request, options.trustProxy))
      : null;
    if (inviteToken && !managedInvite) {
      refuse(response, 400, "INVITE_INVALID");
      return;
    }
    let target = managedInvite?.target;
    let serverPassword = managedInvite?.serverPassword ?? "";
    let passwordFromVisitor = false;
    const channel = requestedChannel || managedInvite?.channel || "";
    if (!managedInvite) {
      try {
        const visitor = await resolveVisitorTarget(options.adminService, body);
        const typed = typeof body.serverPassword === "string" ? body.serverPassword.slice(0, 512) : "";
        target = visitor.target;
        // A configured server keeps its saved password unless the visitor retries with another one.
        serverPassword = visitor.listed && !typed.trim() ? visitor.serverPassword : typed;
        passwordFromVisitor = typed.trim() !== "";
      } catch {
        refuse(response, 400, "TARGET_NOT_ALLOWED");
        return;
      }
    }
    if (!target) {
      refuse(response, 400, "TARGET_NOT_ALLOWED");
      return;
    }

    const targetKey = teamSpeakTargetKey(target);
    if (passwordFromVisitor) {
      const waitMs = passwordBackoff.retryAfterMs(targetKey);
      if (waitMs > 0) {
        response.setHeader("Retry-After", String(Math.ceil(waitMs / 1000)));
        refuse(response, 429, "RATE_LIMITED");
        return;
      }
    }
    const ticket = options.voiceBridgeOptions.joinTickets.create({
      target,
      serverPassword,
      nickname,
      ...(passwordFromVisitor
        ? {
            reportPasswordOutcome: (accepted: boolean) =>
              accepted ? passwordBackoff.recordSuccess(targetKey) : passwordBackoff.recordFailure(targetKey),
          }
        : {}),
      ...(channel ? { channel } : {}),
      ...(identity ? { identity, rememberIdentity: true } : body.rememberIdentity === true ? { rememberIdentity: true } : {}),
      ...(accelerationRequested ? { accelerated: true, ...(requestedRelayId ? { accelerationRelayId: requestedRelayId } : {}) } : {}),
    });
    response.status(201).json({ ok: true, ticket });
  });
}
