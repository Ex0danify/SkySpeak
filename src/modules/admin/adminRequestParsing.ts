import { AdminInputError, type AdminSettingsInput, type RelayNodeInput } from "./adminService.js";
import type { ServerInput } from "./adminServerService.js";
import { PRIVACY_NOTICE_URL_MAX, WELCOME_LANGUAGE_MAX } from "./adminSettingsNormalizer.js";
import type { AdminRelayNodeRequest, AdminServerRequest, AdminSettingsRequest, UntrustedBody } from "../../protocol/http/index.js";

export function readSettingsInput(body: UntrustedBody<AdminSettingsRequest>): AdminSettingsInput {
  const relayNodes = Array.isArray(body.relayNodes)
    ? body.relayNodes.map((value): RelayNodeInput => {
        const node = asRecord<AdminRelayNodeRequest>(value);
        return {
          id: typeof node.id === "string" ? node.id.slice(0, 110) : undefined,
          name: typeof node.name === "string" ? node.name.slice(0, 80) : "",
          target: typeof node.target === "string" ? node.target.slice(0, 300) : "",
          enabled: node.enabled === true,
          token: typeof node.token === "string" ? node.token.slice(0, 512) : undefined,
          tokenAction: readPasswordAction(node.tokenAction),
        };
      })
    : undefined;
  return {
    accessMode: body.accessMode === "open" ? "open" : body.accessMode === "fixed" ? "fixed" : (body.accessMode as never),
    siteName: readString(body, "siteName", 80),
    welcomeTexts: readWelcomeTexts(body.welcomeTexts),
    privacyNoticeUrl: typeof body.privacyNoticeUrl === "string" ? body.privacyNoticeUrl.slice(0, PRIVACY_NOTICE_URL_MAX + 1) : undefined,
    webRtcEnabled: body.webRtcEnabled === true,
    webRtcUdpStart: readOptionalInteger(body, "webRtcUdpStart"),
    webRtcUdpEnd: readOptionalInteger(body, "webRtcUdpEnd"),
    identityMintMaxLevel: readOptionalInteger(body, "identityMintMaxLevel"),
    identityMintConcurrency: readOptionalInteger(body, "identityMintConcurrency"),
    identityMintQueueDepth: readOptionalInteger(body, "identityMintQueueDepth"),
    eventLogRetentionDays: readOptionalInteger(body, "eventLogRetentionDays"),
    eventLogMaxRows: readOptionalInteger(body, "eventLogMaxRows"),
    connectionRetentionDays: readOptionalInteger(body, "connectionRetentionDays"),
    connectionMaxRows: readOptionalInteger(body, "connectionMaxRows"),
    logRetentionDays: readOptionalInteger(body, "logRetentionDays"),
    linkPreviewImageKib: readOptionalInteger(body, "linkPreviewImageKib"),
    linkPreviewClickImageKib: readOptionalInteger(body, "linkPreviewClickImageKib"),
    linkPreviewSvgKib: readOptionalInteger(body, "linkPreviewSvgKib"),
    linkPreviewCacheKib: readOptionalInteger(body, "linkPreviewCacheKib"),
    relayNodes,
  };
}

export function readServerInput(body: UntrustedBody<AdminServerRequest>): ServerInput {
  return {
    name: readString(body, "name", 80),
    target: readString(body, "target", 300),
    serverPassword: typeof body.serverPassword === "string" ? body.serverPassword.slice(0, 512) : undefined,
    passwordAction: readPasswordAction(body.passwordAction),
  };
}

function readPasswordAction(value: unknown): "keep" | "replace" | "remove" {
  return value === "replace" || value === "remove" ? value : "keep";
}

const WELCOME_LANGUAGE_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** Welcome texts by language code, non-language keys and non-string values are dropped. */
function readWelcomeTexts(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const texts: Record<string, string> = {};
  for (const [language, text] of Object.entries(value).slice(0, WELCOME_LANGUAGE_MAX)) {
    if (WELCOME_LANGUAGE_PATTERN.test(language) && typeof text === "string") texts[language] = text.slice(0, 500);
  }
  return texts;
}

/** The body of an admin request, read as the declared request `T`: its fields, each still to be checked. */
export function asRecord<T = Record<string, unknown>>(value: unknown): UntrustedBody<T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AdminInputError("INVALID_REQUEST", "Request body is invalid");
  return value as UntrustedBody<T>;
}

export function readString<T>(body: UntrustedBody<T>, key: keyof T & string, max: number): string {
  if (typeof body[key] !== "string" || body[key].length > max) throw new AdminInputError("INVALID_REQUEST", `${key} is invalid`);
  return body[key];
}

function readOptionalInteger<T>(body: UntrustedBody<T>, key: keyof T & string): number | undefined {
  if (body[key] === undefined) return undefined;
  if (typeof body[key] !== "number" || !Number.isSafeInteger(body[key])) {
    throw new AdminInputError("INVALID_REQUEST", `${key} is invalid`);
  }
  return body[key];
}

export function readOptionalString<T>(body: UntrustedBody<T>, key: keyof T & string, max: number): string {
  return typeof body[key] === "string" ? body[key].slice(0, max) : "";
}

export function readOptionalNumber<T>(body: UntrustedBody<T>, key: keyof T & string, fallback: number): number {
  const value = body[key];
  if (value === undefined) return fallback;
  return typeof value === "number" ? value : Number.NaN;
}
