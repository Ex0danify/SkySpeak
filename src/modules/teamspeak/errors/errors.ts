import { banSecondsFromNotice } from "./banNotice.js";
import { requiredLevelFromNotice } from "./identityLevelNotice.js";
import { collectDiagnostics, diagnosticText, type TSErrorDiagnostics } from "./errorDiagnostics.js";
import type { ClientConnectionFailureCode } from "../../../protocol/index.js";
import { ReasonId, TSErrorId, TSTransportError, type TSTransportErrorCode } from "../../../lib/teamspeak/index.js";

export type GatewayErrorCode =
  | "invalid_target"
  | "invalid_nickname"
  | "nickname_in_use"
  | "host_not_found"
  | "unreachable"
  | "connection_refused"
  | "connection_reset"
  | "timeout"
  | "authentication_failed"
  | "channel_password_required"
  | "identity_security_level_too_low"
  | "identity_limit_reached"
  | "client_version_outdated"
  | "flooding"
  | "banned"
  | "kicked"
  | "server_shutting_down"
  | "server_full"
  | "invalid_parameter_size"
  | "connection_initialisation_failed"
  | "protocol_negotiation_failed"
  | "unknown";

export class GatewayError extends Error {
  readonly code: GatewayErrorCode;
  readonly retryable: boolean;
  readonly cause?: unknown;
  readonly diagnostics: TSErrorDiagnostics;

  constructor(code: GatewayErrorCode, message: string, retryable: boolean, cause?: unknown, diagnostics: TSErrorDiagnostics = {}) {
    super(message);
    this.name = "GatewayError";
    this.code = code;
    this.retryable = retryable;
    this.cause = cause;
    this.diagnostics = diagnostics;
  }
}

/**
 * TeamSpeak server error ids.
 * Missing ids fall through to the text heuristics and end up as unknown with the raw detail.
 */
export const TS_SERVER_ERROR_IDS: Readonly<Record<string, GatewayErrorCode>> = {
  [TSErrorId.clientNicknameInUse]: "nickname_in_use",
  [TSErrorId.clientProtocolLimitReached]: "server_full",
  [TSErrorId.clientCouldNotValidateIdentity]: "identity_security_level_too_low",
  [TSErrorId.clientInvalidPassword]: "authentication_failed",
  [TSErrorId.clientTooManyClonesConnected]: "identity_limit_reached",
  [TSErrorId.clientVersionOutdated]: "client_version_outdated",
  [TSErrorId.clientIsFlooding]: "flooding",
  // The invalid parameter size is generic, the connect path decides if it means a nickname.
  [TSErrorId.parameterQuote]: "invalid_parameter_size",
  [TSErrorId.parameterInvalidCount]: "invalid_parameter_size",
  [TSErrorId.parameterInvalid]: "invalid_parameter_size",
  [TSErrorId.parameterNotFound]: "invalid_parameter_size",
  [TSErrorId.parameterConvert]: "invalid_parameter_size",
  [TSErrorId.parameterInvalidSize]: "invalid_parameter_size",
  [TSErrorId.parameterMissing]: "invalid_parameter_size",
  [TSErrorId.parameterChecksum]: "protocol_negotiation_failed",
  // Only ids whose official meaning matches the code, other operation errors must not get relabeled.
  [TSErrorId.failedConnectionInitialisation]: "connection_initialisation_failed",
  [TSErrorId.couldNotResolveHostname]: "host_not_found",
  [TSErrorId.connectionIpProtocolMissing]: "protocol_negotiation_failed",
  [TSErrorId.handshakeFailed]: "protocol_negotiation_failed",
  [TSErrorId.serverIsShuttingDown]: "server_shutting_down",
  [TSErrorId.serverMaxClientsReached]: "server_full",
  [TSErrorId.serverInvalidPassword]: "authentication_failed",
  [TSErrorId.channelInvalidPassword]: "channel_password_required",
  // Slot limit and virtual server limit both look like a full server to the user.
  [TSErrorId.accountingVirtualServerLimitReached]: "server_full",
  [TSErrorId.accountingSlotLimitReached]: "server_full",
  [TSErrorId.connectFailedBanned]: "banned",
  [TSErrorId.renameFailedBanned]: "banned",
  [TSErrorId.banFlooding]: "flooding",
};

/** English message per code, for logs. The browser renders its own text from the code, raw server detail goes in diagnostics. */
export const GATEWAY_ERROR_MESSAGES: Readonly<Record<GatewayErrorCode, string>> = {
  invalid_target: "The TeamSpeak server address is invalid",
  invalid_nickname: "TeamSpeak refused the nickname: it must be 3-30 characters long",
  nickname_in_use: "This nickname is already used by another user on the TeamSpeak server",
  host_not_found: "TeamSpeak server hostname could not be resolved",
  unreachable: "TeamSpeak server is unreachable",
  connection_refused: "TeamSpeak server refused the connection",
  connection_reset: "TeamSpeak connection was reset",
  timeout: "TeamSpeak connection timed out",
  authentication_failed: "TeamSpeak authentication failed",
  channel_password_required: "The TeamSpeak channel requires a password",
  identity_security_level_too_low: "This TeamSpeak identity's security level is below the server requirement",
  identity_limit_reached: "This TeamSpeak identity already holds the maximum number of connections",
  client_version_outdated: "The TeamSpeak server requires a newer client version",
  flooding: "The TeamSpeak server's flood protection refused the connection",
  banned: "You are banned from this TeamSpeak server",
  kicked: "You were kicked from the TeamSpeak server",
  server_shutting_down: "The TeamSpeak server is shutting down",
  connection_initialisation_failed: "The TeamSpeak server refused the connection during initialisation",
  server_full: "The TeamSpeak server is full",
  invalid_parameter_size: "TeamSpeak refused a parameter because its length or value is out of range",
  protocol_negotiation_failed: "TeamSpeak protocol negotiation failed",
  unknown: "TeamSpeak connection failed",
};

/** Codes where reconnecting unchanged cannot work. unknown stays out so an unmapped refusal never becomes a reconnect loop. */
const NON_RETRYABLE_CODES: ReadonlySet<GatewayErrorCode> = new Set<GatewayErrorCode>([
  "invalid_target",
  "invalid_nickname",
  "nickname_in_use",
  "authentication_failed",
  "channel_password_required",
  "identity_security_level_too_low",
  "identity_limit_reached",
  "client_version_outdated",
  "banned",
  "kicked",
  "invalid_parameter_size",
  "connection_initialisation_failed",
  "unknown",
]);

// socketError is left out, the socket error in its cause tells more.
const LIB_TRANSPORT_ERROR_CODES: Readonly<Partial<Record<TSTransportErrorCode, GatewayErrorCode>>> = {
  timeout: "timeout",
  ackTimeout: "timeout",
  malformedData: "protocol_negotiation_failed",
  closedByServer: "connection_reset",
  closed: "connection_reset",
};

function createTSError(code: GatewayErrorCode, cause: unknown, diagnostics: TSErrorDiagnostics): GatewayError {
  if (code === "banned" && diagnostics.banSeconds === undefined) {
    const banSeconds = banSecondsFromNotice(diagnostics.extraMessage);
    if (banSeconds !== undefined) diagnostics.banSeconds = banSeconds;
  }
  if (code === "identity_security_level_too_low" && diagnostics.requiredLevel === undefined) {
    const requiredLevel = requiredLevelFromNotice(diagnostics.extraMessage);
    if (requiredLevel !== undefined) diagnostics.requiredLevel = requiredLevel;
  }
  return new GatewayError(code, GATEWAY_ERROR_MESSAGES[code], !NON_RETRYABLE_CODES.has(code), cause, diagnostics);
}

/** Raw server error id to normalized code. Takes decimal (err.id, id=515) and hex (0x0203) because both show up in logs. */
export function tsServerErrorCode(id: unknown): GatewayErrorCode | null {
  if (id === undefined || id === null) return null;
  const text = String(id).trim().toLowerCase();
  if (/^\d{1,6}$/.test(text)) return TS_SERVER_ERROR_IDS[String(Number(text))] ?? null;
  const hexMatch = /^(?:0x)?([0-9a-f]{4,6})$/.exec(text);
  if (hexMatch) return TS_SERVER_ERROR_IDS[String(parseInt(hexMatch[1], 16))] ?? null;
  return null;
}

// Tries the server error id first, then keywords, the exception class name and transport traits.
export function normalizeTSError(error: unknown): GatewayError {
  if (error instanceof GatewayError) return error;
  const diagnostics = collectDiagnostics(error);
  const text = diagnosticText(error).toLowerCase();

  // The server id names the exact reason so it beats every keyword heuristic.
  // The inline scan covers id=515 for when the SDK does not attach the id.
  const inlineId = /\bid[\s=:]*(\d{3,5})\b/.exec(text)?.[1];
  const serverErrorCode = tsServerErrorCode(diagnostics.id) ?? tsServerErrorCode(diagnostics.code) ?? tsServerErrorCode(inlineId);
  if (serverErrorCode) return createTSError(serverErrorCode, error, diagnostics);

  // Refusals without a stable id. Keep the patterns narrow, words like password or denied
  // show up in unrelated messages and used to steal the classification.
  if (/nickname.{0,20}(length|size)/.test(text)) {
    return createTSError("invalid_nickname", error, diagnostics);
  }
  if (/invalid[\s_-]*parameter[\s_-]*size|parameter.{0,20}(size|out of range)/.test(text)) {
    return createTSError("invalid_parameter_size", error, diagnostics);
  }
  if (/nickname.{0,30}(in use|already (in )?use|taken|exists)|nickname_in_use/.test(text)) {
    return createTSError("nickname_in_use", error, diagnostics);
  }
  if (/channel.{0,30}password|password.{0,30}channel|i_channel_password/.test(text)) {
    return createTSError("channel_password_required", error, diagnostics);
  }
  if (/security ?level|insufficient security|could not validate identity/.test(text)) {
    return createTSError("identity_security_level_too_low", error, diagnostics);
  }
  if (/too many clones|clone.{0,20}(limit|connected)|identity.{0,20}(limit|maximum|max).{0,20}connection/.test(text)) {
    return createTSError("identity_limit_reached", error, diagnostics);
  }
  if (/version.{0,25}(outdated|out of date|too old|not allowed|unsupported)|outdated.{0,25}version/.test(text)) {
    return createTSError("client_version_outdated", error, diagnostics);
  }
  if (/flood/.test(text)) {
    return createTSError("flooding", error, diagnostics);
  }
  if (/\bban(ned)?\b|blacklist|you may retry in/.test(text)) {
    return createTSError("banned", error, diagnostics);
  }
  if (/kicked/.test(text)) {
    return createTSError("kicked", error, diagnostics);
  }
  if (/server.{0,20}shut ?down|server_shutdown|server is shutting down/.test(text)) {
    return createTSError("server_shutting_down", error, diagnostics);
  }
  if (
    /failed[\s_-]*connection[\s_-]*initiali[sz]ation|connection initiali[sz]ation failed|failed to (initialise|initialize) the connection/.test(
      text,
    )
  ) {
    return createTSError("connection_initialisation_failed", error, diagnostics);
  }
  if (/server.{0,25}full|server is full|maximum (number of )?(clients|slots)|slot limit|client protocol limit/.test(text)) {
    return createTSError("server_full", error, diagnostics);
  }
  if (
    /invalid (server )?password|wrong (server )?password|password (is )?(invalid|incorrect|wrong)|password required|i_server_password|authentication failed|not authorized|invalid credential|login (failed|refused)/.test(
      text,
    )
  ) {
    return createTSError("authentication_failed", error, diagnostics);
  }

  // Handshake and crypto errors have no numeric id, so match the class name before the text.
  const errorName = (diagnostics.name ?? "").toLowerCase();
  const transportCode = error instanceof TSTransportError ? LIB_TRANSPORT_ERROR_CODES[error.code] : undefined;
  if (transportCode) return createTSError(transportCode, error, diagnostics);
  if (/invalididentity/.test(errorName)) return createTSError("protocol_negotiation_failed", error, diagnostics);
  if (/timeout/.test(errorName)) {
    return createTSError("timeout", error, diagnostics);
  }

  if (/enotfound|eai_again|host not found|name or service not known|getaddrinfo/.test(text)) {
    return createTSError("host_not_found", error, diagnostics);
  }
  if (/econnrefused|connection refused/.test(text)) {
    return createTSError("connection_refused", error, diagnostics);
  }
  if (/econnreset|econnaborted|connection reset|connection aborted|socket hang up/.test(text)) {
    return createTSError("connection_reset", error, diagnostics);
  }
  if (/timeout|timed out|ack timeout|idle timeout|etimedout/.test(text)) {
    return createTSError("timeout", error, diagnostics);
  }
  if (/ehostunreach|enetunreach|network is unreachable|no route to host|unable to connect|transport error|unexpected eof/.test(text)) {
    return createTSError("unreachable", error, diagnostics);
  }
  if (/handshake|protocol|eax|crypto ?(init|handshake|setup)|init1|signature|license/.test(text)) {
    return createTSError("protocol_negotiation_failed", error, diagnostics);
  }
  return createTSError("unknown", error, diagnostics);
}

export function clientConnectionFailureCode(error: GatewayError, serverPassword = ""): ClientConnectionFailureCode {
  if (error.code === "authentication_failed") {
    return serverPassword.trim() ? "INVALID_SERVER_PASSWORD" : "SERVER_PASSWORD_REQUIRED";
  }
  const mapping: Record<GatewayErrorCode, ClientConnectionFailureCode> = {
    invalid_target: "INVALID_TARGET",
    invalid_nickname: "INVALID_NICKNAME",
    nickname_in_use: "NICKNAME_IN_USE",
    host_not_found: "HOST_NOT_FOUND",
    unreachable: "UNREACHABLE",
    connection_refused: "CONNECTION_REFUSED",
    connection_reset: "CONNECTION_RESET",
    timeout: "TIMEOUT",
    authentication_failed: "SERVER_PASSWORD_REQUIRED",
    channel_password_required: "CHANNEL_PASSWORD_REQUIRED",
    identity_security_level_too_low: "IDENTITY_SECURITY_LEVEL_TOO_LOW",
    identity_limit_reached: "IDENTITY_LIMIT_REACHED",
    client_version_outdated: "CLIENT_VERSION_OUTDATED",
    flooding: "FLOOD_PROTECTION",
    banned: "BANNED",
    kicked: "KICKED",
    server_shutting_down: "SERVER_SHUTTING_DOWN",
    connection_initialisation_failed: "CONNECTION_INITIALISATION_FAILED",
    server_full: "SERVER_FULL",
    // During the connect handshake this id nearly always means a bad nickname, operation errors keep the generic message.
    invalid_parameter_size: "INVALID_NICKNAME",
    protocol_negotiation_failed: "PROTOCOL_NEGOTIATION_FAILED",
    unknown: "CONNECTION_FAILED",
  };
  return mapping[error.code];
}

/**
 * A kick from the server arrives as our own clientleftview, a ban with its own reason id, both with the admin's message.
 * A ban text (a retry time) also counts as a ban.
 */
export function normalizeTSKickedReason(reasonMsg: unknown, reasonId?: unknown, banSeconds?: number): GatewayError {
  const text = typeof reasonMsg === "string" ? reasonMsg.trim() : "";
  const hasReasonId = reasonId !== null && reasonId !== undefined && reasonId !== "";
  const numericReasonId = !hasReasonId ? Number.NaN : typeof reasonId === "number" ? reasonId : Number(reasonId);
  const isBan = /\bban(ned)?\b|blacklist|you may retry in/i.test(text) || numericReasonId === ReasonId.banned;
  const diagnostics: TSErrorDiagnostics = { name: isBan ? "TSBan" : "TSKick" };
  if (text) diagnostics.serverMessage = text;
  if (Number.isFinite(numericReasonId)) diagnostics.id = String(numericReasonId);
  if (isBan && banSeconds !== undefined && Number.isInteger(banSeconds) && banSeconds >= 0) diagnostics.banSeconds = banSeconds;
  return createTSError(isBan ? "banned" : "kicked", reasonMsg, diagnostics);
}

/** Compact error detail for log fields. */
export function describeTSError(error: GatewayError): string {
  const details = error.diagnostics;
  const parts = [
    details.name,
    details.code,
    details.id ? `id=${details.id}` : "",
    details.serverMessage,
    details.banSeconds !== undefined ? `banSeconds=${details.banSeconds}` : "",
    details.requiredLevel !== undefined ? `requiredLevel=${details.requiredLevel}` : "",
    details.syscall,
    details.address ? `address=${details.address}` : "",
    details.port !== undefined ? `port=${details.port}` : "",
    details.cause,
    details.message,
  ].filter(Boolean);
  return parts.length ? parts.join("; ") : error.message;
}
