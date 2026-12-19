import { intlLocale, type Language } from "@/shared/i18n/languages";
import type { MessageKey } from "@/shared/i18n/messageKeys";
import {
  INVITE_LIMITS,
  SETTING_LIMITS,
  TEXT_LIMITS,
  type AdminRefusalCode,
  type HttpServerErrorCode,
  type NumberLimit,
} from "@protocol/http";

type Params = Record<string, string | number>;

/** A text for every code an admin request can be refused with, by the admin API or by the HTTP server around it. */
const REFUSAL_KEYS: Record<AdminRefusalCode | HttpServerErrorCode, MessageKey> = {
  AUTH_REQUIRED: "adminErr_AUTH_REQUIRED",
  PASSWORD_CHANGE_REQUIRED: "changePasswordLead",
  CSRF_REJECTED: "adminErr_CSRF_REJECTED",
  ORIGIN_REJECTED: "adminErr_ORIGIN_REJECTED",
  NOT_INITIALIZED: "adminErr_NOT_INITIALIZED",
  INVALID_PASSWORD: "invalidPassword",
  INVALID_ADMIN_PASSWORD: "setupPasswordShort",
  RATE_LIMITED: "rateLimited",
  INTERNAL_ERROR: "adminErr_INTERNAL_ERROR",
  INVALID_TARGET: "adminErr_INVALID_TARGET",
  INVALID_SERVER_NAME: "adminErr_INVALID_SERVER_NAME",
  SERVER_NAME_TAKEN: "adminErr_SERVER_NAME_TAKEN",
  SERVER_LIMIT: "adminErr_SERVER_LIMIT",
  SERVER_NOT_FOUND: "adminErr_SERVER_NOT_FOUND",
  SERVERS_REQUIRED: "adminErr_SERVERS_REQUIRED",
  INVALID_SERVER_ORDER: "adminErr_INVALID_SERVER_ORDER",
  INVALID_SITE_NAME: "adminErr_INVALID_SITE_NAME",
  INVALID_WELCOME_TEXT: "adminErr_INVALID_WELCOME_TEXT",
  INVALID_PRIVACY_NOTICE_URL: "adminErr_INVALID_PRIVACY_NOTICE_URL",
  INVALID_WEBRTC_PORT_RANGE: "adminErr_INVALID_WEBRTC_PORT_RANGE",
  WEBRTC_PORT_LOCKED: "adminErr_WEBRTC_PORT_LOCKED",
  INVALID_IDENTITY_MINT_LEVEL: "adminErr_INVALID_IDENTITY_MINT_LEVEL",
  INVALID_IDENTITY_MINT_CONCURRENCY: "adminErr_INVALID_IDENTITY_MINT_CONCURRENCY",
  INVALID_IDENTITY_MINT_QUEUE_DEPTH: "adminErr_INVALID_IDENTITY_MINT_QUEUE_DEPTH",
  INVALID_EVENT_LOG_RETENTION: "adminErr_INVALID_EVENT_LOG_RETENTION",
  INVALID_EVENT_LOG_ROWS: "adminErr_INVALID_EVENT_LOG_ROWS",
  INVALID_CONNECTION_RETENTION: "adminErr_INVALID_CONNECTION_RETENTION",
  INVALID_CONNECTION_ROWS: "adminErr_INVALID_CONNECTION_ROWS",
  INVALID_LOG_RETENTION: "adminErr_INVALID_LOG_RETENTION",
  INVALID_LINK_PREVIEW_IMAGE_SIZE: "adminErr_INVALID_LINK_PREVIEW_IMAGE_SIZE",
  INVALID_LINK_PREVIEW_CLICK_IMAGE_SIZE: "adminErr_INVALID_LINK_PREVIEW_CLICK_IMAGE_SIZE",
  INVALID_LINK_PREVIEW_SVG_SIZE: "adminErr_INVALID_LINK_PREVIEW_SVG_SIZE",
  INVALID_LINK_PREVIEW_CACHE_SIZE: "adminErr_INVALID_LINK_PREVIEW_CACHE_SIZE",
  INVALID_RELAY_NAME: "adminErr_INVALID_RELAY_NAME",
  INVALID_RELAY_TARGET: "adminErr_INVALID_RELAY_TARGET",
  INVALID_RELAY_TOKEN: "adminErr_INVALID_RELAY_TOKEN",
  INVALID_INVITE_CHANNEL: "adminErr_INVALID_INVITE_CHANNEL",
  INVALID_INVITE_EXPIRY: "adminErr_INVALID_INVITE_EXPIRY",
  INVALID_INVITE_USES: "adminErr_INVALID_INVITE_USES",
  INVITE_NOT_FOUND: "adminErr_INVITE_NOT_FOUND",
  SESSION_NOT_FOUND: "adminErr_SESSION_NOT_FOUND",
  BACKUP_FAILED: "adminErr_BACKUP_FAILED",
  // The console never sends a request these refuse, and the bundle is a plain link whose failure the browser shows.
  INVALID_REQUEST: "requestFailed",
  JSON_REQUIRED: "requestFailed",
  INVALID_JSON: "requestFailed",
  PAYLOAD_TOO_LARGE: "requestFailed",
  NOT_FOUND: "requestFailed",
  INVALID_ACCESS_MODE: "requestFailed",
  INVALID_WEBRTC_ENABLED: "requestFailed",
  INVALID_RELAY_NODES: "requestFailed",
  INVALID_RELAY_ID: "requestFailed",
  INVALID_INVITE_ID: "requestFailed",
  INVALID_INVITE_QUERY: "requestFailed",
  INVALID_AUDIT_QUERY: "requestFailed",
  INVALID_CONNECTION_QUERY: "requestFailed",
  DIAGNOSTICS_FAILED: "requestFailed",
};

/** Codes that are no refusal: a gateway the console cannot reach, and the reasons of a failed connection test. */
const OTHER_ERROR_KEYS: Record<string, MessageKey> = {
  GATEWAY_UNREACHABLE: "adminErr_GATEWAY_UNREACHABLE",
  PING_UNAVAILABLE: "adminErr_PING_UNAVAILABLE",
  HOST_NOT_FOUND: "adminErr_HOST_NOT_FOUND",
  UNREACHABLE: "adminErr_UNREACHABLE",
  TIMEOUT: "adminErr_TIMEOUT",
  PROTOCOL_NEGOTIATION_FAILED: "adminErr_PROTOCOL_NEGOTIATION_FAILED",
  SERVER_REJECTED: "adminErr_SERVER_REJECTED",
  TARGET_NOT_ALLOWED: "adminErr_TARGET_NOT_ALLOWED",
};

export const ADMIN_ERROR_KEYS: Record<string, MessageKey> = { ...REFUSAL_KEYS, ...OTHER_ERROR_KEYS };

/** The limits a refusal text names. Entries and uses are grouped as the language writes them, ports and sizes are not. */
export function errorParams(code: string, language: Language): Params {
  const range = ({ min, max }: NumberLimit): Params => ({ min, max });
  const count = ({ min, max }: NumberLimit): Params => {
    const locale = intlLocale(language);
    return { min: min.toLocaleString(locale), max: max.toLocaleString(locale) };
  };
  const params: Partial<Record<AdminRefusalCode, Params>> = {
    INVALID_SITE_NAME: { max: TEXT_LIMITS.siteName },
    INVALID_WELCOME_TEXT: { max: TEXT_LIMITS.welcomeText },
    INVALID_PRIVACY_NOTICE_URL: { max: TEXT_LIMITS.privacyNoticeUrl },
    INVALID_SERVER_NAME: { max: TEXT_LIMITS.serverName },
    INVALID_INVITE_CHANNEL: { max: TEXT_LIMITS.inviteChannel },
    INVALID_WEBRTC_PORT_RANGE: { min: SETTING_LIMITS.webRtcUdpStart.min, max: SETTING_LIMITS.webRtcUdpEnd.max },
    INVALID_IDENTITY_MINT_LEVEL: range(SETTING_LIMITS.identityMintMaxLevel),
    INVALID_IDENTITY_MINT_CONCURRENCY: range(SETTING_LIMITS.identityMintConcurrency),
    INVALID_IDENTITY_MINT_QUEUE_DEPTH: range(SETTING_LIMITS.identityMintQueueDepth),
    INVALID_EVENT_LOG_RETENTION: range(SETTING_LIMITS.eventLogRetentionDays),
    INVALID_EVENT_LOG_ROWS: count(SETTING_LIMITS.eventLogMaxRows),
    INVALID_CONNECTION_RETENTION: range(SETTING_LIMITS.connectionRetentionDays),
    INVALID_CONNECTION_ROWS: count(SETTING_LIMITS.connectionMaxRows),
    INVALID_LOG_RETENTION: range(SETTING_LIMITS.logRetentionDays),
    INVALID_LINK_PREVIEW_IMAGE_SIZE: range(SETTING_LIMITS.linkPreviewImageKib),
    INVALID_LINK_PREVIEW_CLICK_IMAGE_SIZE: range(SETTING_LIMITS.linkPreviewClickImageKib),
    INVALID_LINK_PREVIEW_SVG_SIZE: range(SETTING_LIMITS.linkPreviewSvgKib),
    INVALID_LINK_PREVIEW_CACHE_SIZE: range(SETTING_LIMITS.linkPreviewCacheKib),
    INVALID_INVITE_EXPIRY: range(INVITE_LIMITS.expiresInHours),
    INVALID_INVITE_USES: count(INVITE_LIMITS.maxUses),
  };
  return params[code as AdminRefusalCode] ?? {};
}
