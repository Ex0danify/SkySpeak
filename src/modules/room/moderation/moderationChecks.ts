import { MAX_MODERATION_REASON_LENGTH, MAX_U32 } from "../../../protocol/index.js";
import {
  INVALID_CHANNEL_ID,
  INVALID_CHANNEL_PASSWORD,
  INVALID_CLIENT_ID,
  isChannelId,
  isClientId,
  isPassword,
  refusal,
  unless,
  type Check,
  type Payload,
} from "../../../shared/payloadChecks.js";

const isU32 = (value: unknown, min: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= MAX_U32;
const isReason = (value: unknown): boolean =>
  value === undefined || (typeof value === "string" && value.length <= MAX_MODERATION_REASON_LENGTH);

const INVALID_MODERATION_REQUEST = refusal("INVALID_MODERATION_REQUEST", "Moderation request is invalid");

/** A moderation command names the member first, so a malformed one never reaches the roster lookup. */
const moderation =
  (isValid: (payload: Payload) => boolean): Check =>
  (payload) =>
    unless(isClientId(payload.clientId), INVALID_CLIENT_ID) ?? unless(isValid(payload), INVALID_MODERATION_REQUEST);

/** The checks of the commands that act on another member. */
export const MODERATION_CHECKS = {
  moveClient: (p) =>
    unless(isClientId(p.clientId), INVALID_CLIENT_ID) ??
    unless(isChannelId(p.channelId), INVALID_CHANNEL_ID) ??
    unless(isPassword(p.password), INVALID_CHANNEL_PASSWORD),
  kickClient: moderation((p) => (p.scope === "channel" || p.scope === "server") && isReason(p.message)),
  banClient: moderation((p) => isU32(p.seconds, 0) && isReason(p.message)),
  setServerGroup: moderation((p) => isU32(p.groupId, 1) && typeof p.assigned === "boolean"),
  setChannelGroup: moderation((p) => isU32(p.groupId, 1)),
} satisfies Record<string, Check>;
