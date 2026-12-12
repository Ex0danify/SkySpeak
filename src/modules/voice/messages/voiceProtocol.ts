import {
  MAX_AWAY_MESSAGE_LENGTH,
  MAX_CHANNEL_PASSWORD_LENGTH,
  MAX_LINK_PREVIEW_URL_LENGTH,
  MAX_MODERATION_REASON_LENGTH,
  MAX_NICKNAME_LENGTH,
  MAX_POKE_MESSAGE_LENGTH,
  MAX_TEXT_MESSAGE_LENGTH,
  MIN_NICKNAME_LENGTH,
  type ClientCommand,
  type ClientCommandType,
  type ProtocolCode,
} from "../../../protocol/index.js";
import { isRecord } from "../../../shared/typeGuards.js";
import { CHANNEL_COMMAND_CHECKS } from "./voiceChannelProtocol.js";

const MAX_U32 = 2 ** 32 - 1;

type Payload = Record<string, unknown>;
type ProtocolError = { code: ProtocolCode; message: string };
/** A command's payload check, undefined for a well-formed payload. */
type Check = (payload: Payload) => ProtocolError | undefined;

export type ClientCommandResult = ClientCommand | { error: ProtocolError };

const isClientId = (value: unknown): boolean => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 65535;
const isU32 = (value: unknown, min: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= MAX_U32;
const isReason = (value: unknown): boolean =>
  value === undefined || (typeof value === "string" && value.length <= MAX_MODERATION_REASON_LENGTH);
const isText = (value: unknown, maxLength: number): boolean => typeof value === "string" && value.length <= maxLength;
const isChannelId = (value: unknown): boolean => typeof value === "string" && /^\d{1,20}$/.test(value);
const isPassword = (value: unknown): boolean => value === undefined || isText(value, MAX_CHANNEL_PASSWORD_LENGTH);

const refusal = (code: ProtocolCode, message: string): ProtocolError => ({ code, message });
const unless = (valid: boolean, error: ProtocolError): ProtocolError | undefined => (valid ? undefined : error);

const INVALID_CLIENT_ID = refusal("INVALID_CLIENT_ID", "Member id is invalid");
const INVALID_CHANNEL_ID = refusal("INVALID_CHANNEL_ID", "Channel id is invalid");
const INVALID_CHANNEL_PASSWORD = refusal("INVALID_CHANNEL_PASSWORD", "Channel password is invalid");
const INVALID_TEXT_MESSAGE = refusal("INVALID_TEXT_MESSAGE", "Text message is invalid");
const INVALID_MODERATION_REQUEST = refusal("INVALID_MODERATION_REQUEST", "Moderation request is invalid");

/** A moderation command names the member first, so a malformed one never reaches the roster lookup. */
const moderation =
  (isValid: (payload: Payload) => boolean): Check =>
  (payload) =>
    unless(isClientId(payload.clientId), INVALID_CLIENT_ID) ?? unless(isValid(payload), INVALID_MODERATION_REQUEST);

/** Every command with the check of its payload. A command without one does not compile. */
const CHECKS = {
  switchChannel: (p) => unless(isChannelId(p.channelId), INVALID_CHANNEL_ID) ?? unless(isPassword(p.password), INVALID_CHANNEL_PASSWORD),
  moveClient: (p) =>
    unless(isClientId(p.clientId), INVALID_CLIENT_ID) ??
    unless(isChannelId(p.channelId), INVALID_CHANNEL_ID) ??
    unless(isPassword(p.password), INVALID_CHANNEL_PASSWORD),
  sendTextMessage: (p) => unless(isText(p.message, MAX_TEXT_MESSAGE_LENGTH), INVALID_TEXT_MESSAGE),
  sendServerMessage: (p) => unless(isText(p.message, MAX_TEXT_MESSAGE_LENGTH), INVALID_TEXT_MESSAGE),
  sendPrivateMessage: (p) =>
    unless(isText(p.message, MAX_TEXT_MESSAGE_LENGTH), INVALID_TEXT_MESSAGE) ?? unless(isClientId(p.clientId), INVALID_CLIENT_ID),
  poke: (p) =>
    unless(isClientId(p.clientId), INVALID_CLIENT_ID) ??
    unless(isText(p.message, MAX_POKE_MESSAGE_LENGTH), refusal("INVALID_POKE_MESSAGE", "Poke message is invalid")),
  kickClient: moderation((p) => (p.scope === "channel" || p.scope === "server") && isReason(p.message)),
  banClient: moderation((p) => isU32(p.seconds, 0) && isReason(p.message)),
  setServerGroup: moderation((p) => isU32(p.groupId, 1) && typeof p.assigned === "boolean"),
  setChannelGroup: moderation((p) => isU32(p.groupId, 1)),
  ...CHANNEL_COMMAND_CHECKS,
  setAway: (p) =>
    unless(
      typeof p.away === "boolean" && (p.message === undefined || isText(p.message, MAX_AWAY_MESSAGE_LENGTH)),
      refusal("INVALID_AWAY_STATUS", "Away status is invalid"),
    ),
  setNickname: (p) => {
    const nickname = typeof p.nickname === "string" ? p.nickname.trim() : "";
    return unless(
      nickname.length >= MIN_NICKNAME_LENGTH && nickname.length <= MAX_NICKNAME_LENGTH,
      refusal("INVALID_NICKNAME", "Nickname must be 3 to 30 characters long"),
    );
  },
  setWhisperTargets: (p) =>
    unless(
      Array.isArray(p.targetIds) &&
        p.targetIds.length <= 8 &&
        p.targetIds.every((clientId) => isClientId(clientId)) &&
        new Set(p.targetIds).size === p.targetIds.length,
      refusal("INVALID_WHISPER_TARGETS", "Whisper targets are invalid"),
    ),
  setWhisperActive: (p) => unless(typeof p.active === "boolean", refusal("INVALID_WHISPER_STATE", "Whisper state is invalid")),
  setMicrophoneMuted: (p) => unless(typeof p.muted === "boolean", refusal("INVALID_MICROPHONE_STATE", "Microphone state is invalid")),
  setOutputMuted: (p) => unless(typeof p.muted === "boolean", refusal("INVALID_OUTPUT_STATE", "Output state is invalid")),
  setAccompanimentActive: (p) =>
    unless(typeof p.active === "boolean", refusal("INVALID_ACCOMPANIMENT_STATE", "Accompaniment state is invalid")),
  setMemberVolume: (p) =>
    unless(
      isClientId(p.clientId) && typeof p.volume === "number" && Number.isFinite(p.volume) && p.volume >= 0 && p.volume <= 4,
      refusal("INVALID_MEMBER_VOLUME", "Member volume is invalid"),
    ),
  latencyProbe: (p) => unless(isText(p.sequence, 64), refusal("INVALID_LATENCY_PROBE", "Latency probe id is invalid")),
  getLinkPreview: (p) =>
    unless(
      isText(p.url, MAX_LINK_PREVIEW_URL_LENGTH) && (p.full === undefined || typeof p.full === "boolean"),
      refusal("INVALID_LINK_PREVIEW_REQUEST", "Link preview request is invalid"),
    ),
  getIdentity: () => undefined,
} satisfies Record<ClientCommandType, Check>;

export function parseClientCommand(raw: string): ClientCommandResult {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { error: refusal("INVALID_JSON", "Message is not valid JSON") };
  }
  if (!isRecord(value) || typeof value.type !== "string") {
    return { error: refusal("INVALID_MESSAGE", "Message type must not be empty") };
  }
  if (value.requestId !== undefined && (typeof value.requestId !== "string" || value.requestId.length > 64)) {
    return { error: refusal("INVALID_REQUEST_ID", "Request id is invalid") };
  }
  if (!Object.hasOwn(CHECKS, value.type)) {
    return { error: refusal("UNKNOWN_MESSAGE_TYPE", "Unsupported message type") };
  }
  if (!isRecord(value.payload)) {
    return { error: refusal("INVALID_PAYLOAD", "Message payload is invalid") };
  }
  const type = value.type as ClientCommandType;
  const error = CHECKS[type](value.payload);
  if (error) return { error };
  // The check of its type is what makes the payload that command's.
  return {
    type,
    ...(typeof value.requestId === "string" ? { requestId: value.requestId } : {}),
    payload: value.payload,
  } as ClientCommand;
}
