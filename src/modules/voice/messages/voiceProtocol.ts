import {
  MAX_AWAY_MESSAGE_LENGTH,
  MAX_NICKNAME_LENGTH,
  MIN_NICKNAME_LENGTH,
  type ClientCommand,
  type ClientCommandType,
} from "../../../protocol/index.js";
import { isRecord } from "../../../shared/typeGuards.js";
import {
  INVALID_CHANNEL_ID,
  INVALID_CHANNEL_PASSWORD,
  isChannelId,
  isClientId,
  isPassword,
  isText,
  refusal,
  unless,
  type Check,
  type ProtocolError,
} from "../../../shared/payloadChecks.js";
import { CHAT_CHECKS, MODERATION_CHECKS } from "../../room/index.js";
import { CHANNEL_COMMAND_CHECKS } from "./voiceChannelProtocol.js";

export type ClientCommandResult = ClientCommand | { error: ProtocolError };

/** Every command with the check of its payload. A command without one does not compile. */
const CHECKS = {
  switchChannel: (p) => unless(isChannelId(p.channelId), INVALID_CHANNEL_ID) ?? unless(isPassword(p.password), INVALID_CHANNEL_PASSWORD),
  ...MODERATION_CHECKS,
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
  ...CHAT_CHECKS,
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
