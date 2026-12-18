import { identityFromString, type Identity } from "../teamspeak/index.js";
import { MAX_IDENTITY_LENGTH, MAX_NICKNAME_LENGTH } from "../../protocol/index.js";
import type { JoinTicketRequest, UntrustedBody } from "../../protocol/http/index.js";

/** What a join request asks for, cut to size. Nothing here has been checked against the gateway's settings yet. */
export interface JoinRequest {
  nickname: string;
  channel: string;
  invite: string;
  /** Set only for an identity that can be read. A stale or corrupt one is dropped so it cannot block a normal join. */
  identity?: Identity;
  rememberIdentity: boolean;
  accelerated: boolean;
  accelerationRelayId: string;
}

function trimmed(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

/** The identity in a request, undefined when it is missing, too long or not one. */
export function readIdentity(value: unknown): Identity | undefined {
  if (typeof value !== "string" || !value || value.length > MAX_IDENTITY_LENGTH) return undefined;
  try {
    return identityFromString(value);
  } catch {
    return undefined;
  }
}

export function parseJoinRequest(body: UntrustedBody<JoinTicketRequest>): JoinRequest {
  const identity = readIdentity(body.identity);
  const accelerationRelayId = trimmed(body.accelerationRelayId, 110);
  return {
    nickname: trimmed(body.nickname, MAX_NICKNAME_LENGTH),
    channel: trimmed(body.channel, 100),
    invite: trimmed(body.invite, 128),
    ...(identity ? { identity } : {}),
    rememberIdentity: identity !== undefined || body.rememberIdentity === true,
    accelerated: body.accelerated === true || accelerationRelayId !== "",
    accelerationRelayId,
  };
}
