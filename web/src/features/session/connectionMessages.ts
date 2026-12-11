import { CLOSE_REASON, GATEWAY_CLOSE, type GatewayCloseCode } from "@protocol";
import { text, type LocalizedText } from "@/shared/i18n/localizedText";
import { useFormat } from "@/shared/i18n/useFormat";
import {
  CONNECTION_FAILURE_CODES,
  NICKNAME_LENGTH_SIGNATURE,
  errorKey,
  normalizedClientErrorCode,
  safeClientErrorCode,
  safeClientErrorDetail,
} from "@/features/session/sessionErrors";

/** Codes `/api/join-ticket` answers with. Each has its own text (`joinErr_<CODE>`) or falls through
 *  to the connection-failure text of the same code. */
export const JOIN_TICKET_CODES: ReadonlySet<string> = new Set([
  "TARGET_NOT_ALLOWED",
  "ACCELERATION_UNAVAILABLE",
  "INVALID_NICKNAME",
  "INVITE_INVALID",
]);

/** Codes a command refusal (`{ type: "error" }`) can carry. `opErr_<CODE>` where the wording differs
 *  from the same code on a failed connection (OPERATION_CODES_WITH_OWN_TEXT), `err_<CODE>` otherwise. */
export const OPERATION_ERROR_CODES: ReadonlySet<string> = new Set([
  "INVALID_JSON",
  "INVALID_MESSAGE",
  "INVALID_REQUEST_ID",
  "UNKNOWN_MESSAGE_TYPE",
  "INVALID_PAYLOAD",
  "INVALID_CHANNEL_ID",
  "INVALID_CHANNEL_PASSWORD",
  "INVALID_CLIENT_ID",
  "INVALID_TEXT_MESSAGE",
  "INVALID_POKE_MESSAGE",
  "INVALID_MODERATION_REQUEST",
  "INVALID_CHANNEL_REQUEST",
  "INVALID_AWAY_STATUS",
  "INVALID_NICKNAME",
  "INVALID_MICROPHONE_STATE",
  "INVALID_OUTPUT_STATE",
  "INVALID_ACCOMPANIMENT_STATE",
  "INVALID_LATENCY_PROBE",
  "INVALID_LINK_PREVIEW_REQUEST",
  "LINK_PREVIEW_INVALID",
  "LINK_PREVIEW_BLOCKED",
  "LINK_PREVIEW_FAILED",
  "LINK_PREVIEW_TOO_LARGE",
  "LINK_PREVIEW_UNSUPPORTED",
  "LINK_PREVIEW_RATE_LIMITED",
  "INVALID_AUDIO_FRAME",
  "INVALID_MEMBER_VOLUME",
  "INVALID_WHISPER_TARGETS",
  "INVALID_WHISPER_STATE",
  "NO_WHISPER_TARGETS",
  "WEBRTC_DISABLED",
  "SESSION_NOT_READY",
  "CHANNEL_SWITCH_FAILED",
  "CHANNEL_PASSWORD_REQUIRED",
  "CHANNEL_FULL",
  "ALREADY_IN_CHANNEL",
  "CANNOT_MOVE_SELF",
  "CANNOT_MODERATE_SELF",
  "GROUP_NOT_FOUND",
  "CHANNEL_NOT_FOUND",
  "CHANNEL_MOVE_INTO_ITSELF",
  "CHANNEL_NAME_IN_USE",
  "CHANNEL_NAME_TOO_LONG",
  "CHANNEL_DEFAULT_NOT_PERMANENT",
  "CHANNEL_SETTINGS_CONFLICT",
  "CHANNEL_PARENT_NOT_PERMANENT",
  "NICKNAME_IN_USE",
  "CLIENT_VERSION_OUTDATED",
  "FLOOD_PROTECTION",
  "BANNED",
  "KICKED",
  "PERMISSION_DENIED",
  "CLIENT_NOT_FOUND",
  "CONNECTION_INITIALISATION_FAILED",
  "OPERATION_FAILED",
]);
const OPERATION_CODES_WITH_OWN_TEXT: ReadonlySet<string> = new Set([
  "NICKNAME_IN_USE",
  "CLIENT_VERSION_OUTDATED",
  "FLOOD_PROTECTION",
  "BANNED",
]);

export function joinTicketReason(code: string, detail?: unknown): LocalizedText {
  const normalized = normalizedClientErrorCode(code);
  return JOIN_TICKET_CODES.has(normalized) ? text(errorKey(normalized, "joinErr")) : connectionFailureMessage(normalized, detail);
}

/** Close codes the gateway never sends: the browser reports a transport drop as 1006, a proxy may answer 1011. */
const TRANSPORT_CLOSE_CODES = { 1006: "GATEWAY_NETWORK_LOST", 1011: "GATEWAY_SESSION_ENDED" } as const;

/**
 * The failure a close code stands for when its reason is missing or unknown. Every gateway close code needs an entry, a plain
 * leave (NORMAL) stays silent and needs none.
 */
export const GATEWAY_CLOSE_CODE_CODES: Readonly<Record<number, string>> = {
  [GATEWAY_CLOSE.GOING_AWAY]: "GATEWAY_RESTARTING",
  [GATEWAY_CLOSE.POLICY_VIOLATION]: "CONNECTION_FAILED",
  [GATEWAY_CLOSE.JOIN_TICKET_REQUIRED]: "JOIN_TICKET_REQUIRED",
  [GATEWAY_CLOSE.CONNECT_FAILED]: "CONNECTION_FAILED",
  [GATEWAY_CLOSE.GATEWAY_FULL]: "GATEWAY_FULL",
  [GATEWAY_CLOSE.IDENTITY_IN_USE]: "IDENTITY_IN_USE",
  [GATEWAY_CLOSE.ACCELERATION_UNAVAILABLE]: "ACCELERATION_UNAVAILABLE",
  ...TRANSPORT_CLOSE_CODES,
} satisfies Record<Exclude<GatewayCloseCode, typeof GATEWAY_CLOSE.NORMAL>, string>;

/** A plain leave stays silent, unless its reason says an admin ended the session. */
export function closeIsFailure(code: number, reason: string): boolean {
  return code !== GATEWAY_CLOSE.NORMAL || reason === CLOSE_REASON.ADMIN_TERMINATED;
}

export function closeErrorCode(code: number, reason = ""): string {
  const closeCode = normalizedClientErrorCode(reason, "");
  // The gateway repeats the failure code in the close reason. Trust it when the browser can explain that code, otherwise
  // fall back to the numeric close code so even a silent close maps to an actionable message.
  if (closeCode && CONNECTION_FAILURE_CODES.has(closeCode)) return closeCode;
  return GATEWAY_CLOSE_CODE_CODES[code] ?? "CONNECTION_FAILED";
}

/**
 * A ban with the moment it ends. The gateway gives the seconds it lasts, the end is worked out on arrival from this browser's
 * own clock, which is the one the person reads it against. The date is written in the language of that moment.
 */
function bannedMessage(banSeconds: number | undefined): LocalizedText {
  if (banSeconds === undefined) return text(errorKey("BANNED"));
  if (banSeconds === 0) return text("bannedPermanent");
  return text("bannedUntil", { until: useFormat().dateTime(Date.now() + banSeconds * 1000) });
}

export function connectionFailureMessage(code: string, detail?: unknown, banSeconds?: number): LocalizedText {
  const normalized = normalizedClientErrorCode(code);
  if (normalized === "BANNED") return bannedMessage(banSeconds);
  if (CONNECTION_FAILURE_CODES.has(normalized)) return text(errorKey(normalized));
  const safeCode = safeClientErrorCode(normalized);
  const safeDetail = safeClientErrorDetail(detail);
  // The gateway classifies a refused nickname before it reaches the browser, but explain the raw TeamSpeak signature too so a
  // nickname problem never ends up as the generic "check your network" fallback.
  if (safeDetail && NICKNAME_LENGTH_SIGNATURE.test(safeDetail)) return text(errorKey("INVALID_NICKNAME"));
  return safeDetail
    ? text("connectionFailedUnknownDetail", { code: safeCode, detail: safeDetail })
    : text("connectionFailedUnknown", { code: safeCode });
}

export function closeReason(code: number, reason = ""): LocalizedText {
  return connectionFailureMessage(closeErrorCode(code, reason));
}

export function protocolErrorMessage(code: string, fallback: string, params?: Record<string, unknown>): LocalizedText {
  const normalized = normalizedClientErrorCode(code, "OPERATION_FAILED");
  if (OPERATION_ERROR_CODES.has(normalized)) {
    const key = errorKey(normalized, OPERATION_CODES_WITH_OWN_TEXT.has(normalized) ? "opErr" : "err");
    // The gateway names the permission a refusal lacked. It rides along as a param for whoever shows the refusal.
    const permission = params?.permission;
    const named = normalized === "PERMISSION_DENIED" && typeof permission === "string" && /^[a-z0-9_]{1,80}$/.test(permission);
    return named ? text(key, { permission }) : text(key);
  }
  const safeCode = safeClientErrorCode(normalized);
  const safeFallback = safeClientErrorDetail(fallback);
  return safeFallback
    ? text("operationFailedUnknownDetail", { code: safeCode, detail: safeFallback })
    : text("operationFailedUnknown", { code: safeCode });
}
