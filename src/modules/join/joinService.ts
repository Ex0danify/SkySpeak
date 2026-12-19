import { teamSpeakTargetKey, type TeamSpeakTarget } from "../../shared/teamSpeakTarget.js";
import type { JoinTicketErrorCode } from "../../protocol/index.js";
import type { JoinTicketRequest, UntrustedBody } from "../../protocol/http/index.js";
import type { GatewayPolicy } from "./gatewayPolicy.js";
import { parseJoinRequest, type JoinRequest } from "./joinRequest.js";
import type { JoinTicketPayload, JoinTicketStore } from "./joinTicket.js";
import type { ServerPasswordBackoff } from "./serverPasswordBackoff.js";
import { resolveVisitorTarget } from "./visitorTarget.js";

export type JoinRefusalCode = Exclude<JoinTicketErrorCode, "ORIGIN_REJECTED" | "NOT_INITIALIZED">;

/** `retryAfterSeconds` is set when a typed server password has to wait. */
export type JoinResult = { ok: true; ticket: string } | { ok: false; code: JoinRefusalCode; retryAfterSeconds?: number };

export interface JoinContext {
  /** The visitor's address, recorded when a managed invite is used. */
  clientIp: string;
}

/** Where the visitor goes and with what password. */
interface Destination {
  target: TeamSpeakTarget;
  serverPassword: string;
  channel: string;
  /** The password was typed by the visitor, so the server's verdict on it feeds the backoff. */
  typedPassword: boolean;
}

const refuse = (code: JoinRefusalCode, retryAfterSeconds?: number): JoinResult => ({
  ok: false,
  code,
  ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
});

/**
 * Decides whether a visitor may join and issues the ticket that opens the voice socket. The checks run in a fixed
 * order, which decides the error a request with several faults sees. Everything that can refuse comes before the
 * invite is used up.
 */
export class JoinService {
  constructor(
    private readonly policy: GatewayPolicy,
    private readonly tickets: JoinTicketStore,
    private readonly passwordBackoff: ServerPasswordBackoff,
  ) {}

  async requestTicket(body: UntrustedBody<JoinTicketRequest>, context: JoinContext): Promise<JoinResult> {
    const request = parseJoinRequest(body);
    if (!request.nickname) return refuse("INVALID_NICKNAME");
    if (request.accelerated && !this.relayAvailable(request.accelerationRelayId)) return refuse("ACCELERATION_UNAVAILABLE");

    const destination = await this.resolveDestination(request, body, context);
    if (!destination) return refuse(request.invite ? "INVITE_INVALID" : "TARGET_NOT_ALLOWED");

    const targetKey = teamSpeakTargetKey(destination.target);
    if (destination.typedPassword) {
      const waitMs = this.passwordBackoff.retryAfterMs(targetKey);
      if (waitMs > 0) return refuse("RATE_LIMITED", Math.ceil(waitMs / 1000));
    }
    return { ok: true, ticket: this.tickets.create(this.buildPayload(request, destination, targetKey)) };
  }

  private relayAvailable(relayId: string): boolean {
    const relays = this.policy.getAccelerationRelayOptions();
    return relayId ? relays.some((relay) => relay.id === relayId) : relays.length > 0;
  }

  /** A managed invite fixes the target, otherwise the visitor's own choice is checked. Null when neither works. */
  private async resolveDestination(
    request: JoinRequest,
    body: UntrustedBody<JoinTicketRequest>,
    context: JoinContext,
  ): Promise<Destination | null> {
    if (request.invite) {
      const invite = this.policy.consumeManagedInvite(request.invite, context.clientIp);
      if (!invite) return null;
      return {
        target: invite.target,
        serverPassword: invite.serverPassword,
        channel: request.channel || invite.channel,
        typedPassword: false,
      };
    }
    try {
      const visitor = await resolveVisitorTarget(this.policy, body);
      const typed = typeof body.serverPassword === "string" ? body.serverPassword.slice(0, 512) : "";
      // A configured server keeps its saved password unless the visitor retries with another one.
      const serverPassword = visitor.listed && !typed.trim() ? visitor.serverPassword : typed;
      return { target: visitor.target, serverPassword, channel: request.channel, typedPassword: typed.trim() !== "" };
    } catch {
      return null;
    }
  }

  private buildPayload(request: JoinRequest, destination: Destination, targetKey: string): JoinTicketPayload {
    const backoff = this.passwordBackoff;
    return {
      target: destination.target,
      serverPassword: destination.serverPassword,
      nickname: request.nickname,
      ...(destination.typedPassword
        ? {
            reportPasswordOutcome: (accepted: boolean) => (accepted ? backoff.recordSuccess(targetKey) : backoff.recordFailure(targetKey)),
          }
        : {}),
      ...(destination.channel ? { channel: destination.channel } : {}),
      ...(request.identity ? { identity: request.identity } : {}),
      ...(request.rememberIdentity ? { rememberIdentity: true } : {}),
      ...(request.accelerated
        ? { accelerated: true, ...(request.accelerationRelayId ? { accelerationRelayId: request.accelerationRelayId } : {}) }
        : {}),
    };
  }
}
