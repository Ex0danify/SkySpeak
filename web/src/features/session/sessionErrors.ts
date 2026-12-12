import { BRIDGE_CONNECTION_FAILURE_CODES, CLIENT_CONNECTION_FAILURE_CODES, type GATEWAY_CLOSE, type JoinTicketErrorCode } from "@protocol";
import type { MessageKey } from "@/shared/i18n/messageKeys";

const MAX_VISIBLE_ERROR_CODE_LENGTH = 64;
const CLIENT_ERROR_CODE_ALIASES: Record<string, string> = {
  PASSWORD_REQUIRED: "SERVER_PASSWORD_REQUIRED",
  INVALID_PASSWORD: "INVALID_SERVER_PASSWORD",
  AUTHENTICATION_FAILED: "INVALID_SERVER_PASSWORD",
  TS_CONNECT_FAILED: "CONNECTION_FAILED",
  TEAM_SPEAK_CONNECT_FAILED: "CONNECTION_FAILED",
  "ADMIN-TERMINATED": "ADMIN_TERMINATED",
};

/** Keep codes useful to the user without allowing an unbounded server value into the UI. */
export function safeClientErrorCode(value: unknown): string {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized.slice(0, MAX_VISIBLE_ERROR_CODE_LENGTH);
}

/** The code shown next to a connection error, never empty. */
export function visibleErrorCode(value: unknown): string {
  return safeClientErrorCode(value) || "CONNECTION_FAILED";
}

export function normalizedClientErrorCode(value: unknown, fallback = "CONNECTION_FAILED"): string {
  const safe = safeClientErrorCode(value);
  return CLIENT_ERROR_CODE_ALIASES[safe] ?? (safe || fallback);
}

export function safeClientErrorDetail(value: unknown): string {
  return (
    String(value ?? "")
      // eslint-disable-next-line no-control-regex -- control characters are exactly what is stripped
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160)
  );
}

/**
 * TeamSpeak has no dedicated error for a refused nickname, one outside its length rules gets "invalid parameter size" and
 * server error id 1541. That signature is the only machine-readable hint the gateway can forward, so the matcher sits next to
 * the message builder.
 */
export const NICKNAME_LENGTH_SIGNATURE = /invalid[\s_-]*parameter[\s_-]*size|\bid[\s=:]*1541\b|nickname.{0,30}(?:length|size)/i;

/**
 * Every code this client can explain for a failed connection, each with an `err_<CODE>` key. Only codes listed here count as
 * explainable, which also keeps gateway close codes from being replaced by an unknown close reason.
 */
export const CONNECTION_FAILURE_CODES: ReadonlySet<string> = new Set<string>([
  ...CLIENT_CONNECTION_FAILURE_CODES,
  ...BRIDGE_CONNECTION_FAILURE_CODES,
  // Join-ticket refusals without a text of their own fall through to these.
  ...(["ORIGIN_REJECTED", "NOT_INITIALIZED", "RATE_LIMITED"] satisfies JoinTicketErrorCode[]),
  // The reasons of the gateway's own refusals, named like their close code.
  ...([
    "JOIN_TICKET_REQUIRED",
    "GATEWAY_FULL",
    "IDENTITY_IN_USE",
    "ACCELERATION_UNAVAILABLE",
    "PROTOCOL_MISMATCH",
  ] satisfies (keyof typeof GATEWAY_CLOSE)[]),
  // What the browser reads from a close without a usable reason.
  "GATEWAY_NETWORK_LOST",
  "GATEWAY_SESSION_ENDED",
  "GATEWAY_RESTARTING",
  "ADMIN_TERMINATED",
]);

/** `err_<CODE>` key of a wire code. The key set is pinned by the code-completeness test. */
export function errorKey(code: string, prefix: "err" | "opErr" | "joinErr" = "err"): MessageKey {
  // Wire codes are open strings; the code-completeness test pins that every code has its key.
  return `${prefix}_${code}` as MessageKey;
}
