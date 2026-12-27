import { randomBytes } from "node:crypto";
import { parseTeamSpeakTarget, type TeamSpeakTarget } from "../../shared/teamSpeakTarget.js";
import type { AccessMode, PersistedRelayNode, SettingsUpdate, GatewayDatabase } from "../../infra/persistence/database.js";
import { decryptSecret, encryptSecret } from "../../infra/security/secretCrypto.js";
import { DEFAULT_ACCELERATION_RELAY_PORT } from "../relay/index.js";
import { DEFAULT_WEBRTC_UDP_PORT_RANGE } from "../../config/webrtcAudioOptions.js";
import { DEFAULT_IDENTITY_MINT_POLICY } from "../../config/identityMintPolicy.js";
import { DEFAULT_LINK_PREVIEW_KIB, type LinkPreviewKib } from "../../config/linkPreviewLimits.js";
import {
  type AdminRefusalCode,
  MAX_RELAY_NODES,
  MIN_RELAY_TOKEN_LENGTH,
  type NumberLimit,
  SETTING_LIMITS,
  TEXT_LIMITS,
} from "../../protocol/http/index.js";
import { DEFAULT_RETENTION_POLICY } from "../../config/retentionPolicy.js";
import { AdminInputError } from "./adminErrors.js";
import { mergeWelcomeTexts, normalizePrivacyNoticeUrl } from "./siteCopy.js";

type StoredSettings = ReturnType<GatewayDatabase["getSettings"]>;

export interface AdminSettingsInput {
  accessMode: AccessMode;
  siteName: string;
  /** Texts to store by language code, a language left out keeps its text and an empty one clears it. */
  welcomeTexts?: Record<string, string>;
  /** An http(s) address, empty clears it, left out keeps it. */
  privacyNoticeUrl?: string;
  webRtcEnabled: boolean;
  webRtcUdpStart?: number;
  webRtcUdpEnd?: number;
  identityMintMaxLevel?: number;
  identityMintConcurrency?: number;
  identityMintQueueDepth?: number;
  eventLogRetentionDays?: number;
  eventLogMaxRows?: number;
  connectionRetentionDays?: number;
  connectionMaxRows?: number;
  logRetentionDays?: number;
  linkPreviewImageKib?: number;
  linkPreviewClickImageKib?: number;
  linkPreviewSvgKib?: number;
  linkPreviewCacheKib?: number;
  relayNodes?: RelayNodeInput[];
}

export interface RelayNodeInput {
  id?: string;
  name: string;
  target: string;
  enabled: boolean;
  token?: string;
  tokenAction?: "keep" | "replace" | "remove";
}

function boundedInteger(value: number, { min, max }: NumberLimit, code: AdminRefusalCode, message: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new AdminInputError(code, message);
  return value;
}

function wholeSetting(value: number, name: keyof typeof SETTING_LIMITS, code: AdminRefusalCode, label: string): number {
  const limit = SETTING_LIMITS[name];
  return boundedInteger(value, limit, code, `${label} must be between ${limit.min} and ${limit.max}`);
}

function checkUdpPort(port: number, limit: NumberLimit, end: "start" | "end"): void {
  const message = `WebRTC UDP ${end} port must be between ${limit.min} and ${limit.max}`;
  boundedInteger(port, limit, "INVALID_WEBRTC_PORT_RANGE", message);
}

export function normalizeSettings(input: AdminSettingsInput, current: StoredSettings): SettingsUpdate {
  const siteName = input.siteName.trim();
  const welcomeTexts = mergeWelcomeTexts(current.welcomeTexts, input.welcomeTexts);
  const privacyNoticeUrl = normalizePrivacyNoticeUrl(input.privacyNoticeUrl ?? current.privacyNoticeUrl);
  if (!siteName || siteName.length > TEXT_LIMITS.siteName) {
    throw new AdminInputError("INVALID_SITE_NAME", `Site name must contain 1 to ${TEXT_LIMITS.siteName} characters`);
  }
  if (Object.values(welcomeTexts).some((text) => text.length > TEXT_LIMITS.welcomeText)) {
    throw new AdminInputError("INVALID_WELCOME_TEXT", `Welcome text cannot exceed ${TEXT_LIMITS.welcomeText} characters`);
  }
  if (input.accessMode !== "fixed" && input.accessMode !== "open") {
    throw new AdminInputError("INVALID_ACCESS_MODE", "Access mode is invalid");
  }
  if (typeof input.webRtcEnabled !== "boolean") {
    throw new AdminInputError("INVALID_WEBRTC_ENABLED", "WebRTC enabled value is invalid");
  }
  const webRtcUdpStart = input.webRtcUdpStart ?? current.webRtcUdpStart ?? DEFAULT_WEBRTC_UDP_PORT_RANGE[0];
  const webRtcUdpEnd = input.webRtcUdpEnd ?? current.webRtcUdpEnd ?? DEFAULT_WEBRTC_UDP_PORT_RANGE[1];
  checkUdpPort(webRtcUdpStart, SETTING_LIMITS.webRtcUdpStart, "start");
  checkUdpPort(webRtcUdpEnd, SETTING_LIMITS.webRtcUdpEnd, "end");
  if (webRtcUdpStart > webRtcUdpEnd) {
    throw new AdminInputError("INVALID_WEBRTC_PORT_RANGE", "WebRTC UDP start port must not exceed the end port");
  }
  if (current.webRtcEnabled && (webRtcUdpStart !== current.webRtcUdpStart || webRtcUdpEnd !== current.webRtcUdpEnd)) {
    throw new AdminInputError("WEBRTC_PORT_LOCKED", "Disable WebRTC and save before changing its UDP port range");
  }

  const identityMintMaxLevel = wholeSetting(
    input.identityMintMaxLevel ?? current.identityMintMaxLevel ?? DEFAULT_IDENTITY_MINT_POLICY.maxLevel,
    "identityMintMaxLevel",
    "INVALID_IDENTITY_MINT_LEVEL",
    "Identity mint max level",
  );
  const identityMintConcurrency = wholeSetting(
    input.identityMintConcurrency ?? current.identityMintConcurrency ?? DEFAULT_IDENTITY_MINT_POLICY.concurrency,
    "identityMintConcurrency",
    "INVALID_IDENTITY_MINT_CONCURRENCY",
    "Identity mint concurrency",
  );
  const identityMintQueueDepth = wholeSetting(
    input.identityMintQueueDepth ?? current.identityMintQueueDepth ?? DEFAULT_IDENTITY_MINT_POLICY.queueDepth,
    "identityMintQueueDepth",
    "INVALID_IDENTITY_MINT_QUEUE_DEPTH",
    "Identity mint queue depth",
  );
  const retention = {
    eventLog: {
      days: wholeSetting(
        input.eventLogRetentionDays ?? current.retention.eventLog.days ?? DEFAULT_RETENTION_POLICY.eventLog.days,
        "eventLogRetentionDays",
        "INVALID_EVENT_LOG_RETENTION",
        "Event log retention in days",
      ),
      maxRows: wholeSetting(
        input.eventLogMaxRows ?? current.retention.eventLog.maxRows ?? DEFAULT_RETENTION_POLICY.eventLog.maxRows,
        "eventLogMaxRows",
        "INVALID_EVENT_LOG_ROWS",
        "Event log size in entries",
      ),
    },
    connections: {
      days: wholeSetting(
        input.connectionRetentionDays ?? current.retention.connections.days ?? DEFAULT_RETENTION_POLICY.connections.days,
        "connectionRetentionDays",
        "INVALID_CONNECTION_RETENTION",
        "Connection history retention in days",
      ),
      maxRows: wholeSetting(
        input.connectionMaxRows ?? current.retention.connections.maxRows ?? DEFAULT_RETENTION_POLICY.connections.maxRows,
        "connectionMaxRows",
        "INVALID_CONNECTION_ROWS",
        "Connection history size in entries",
      ),
    },
    logs: {
      days: wholeSetting(
        input.logRetentionDays ?? current.retention.logs.days ?? DEFAULT_RETENTION_POLICY.logs.days,
        "logRetentionDays",
        "INVALID_LOG_RETENTION",
        "Log retention in days",
      ),
    },
  };

  const linkPreview = normalizeLinkPreview(input, current);

  return {
    siteName,
    welcomeTexts,
    privacyNoticeUrl,
    accessMode: input.accessMode,
    webRtcEnabled: input.webRtcEnabled,
    webRtcUdpStart,
    webRtcUdpEnd,
    identityMintMaxLevel,
    identityMintConcurrency,
    identityMintQueueDepth,
    retention,
    linkPreview,
  };
}

function normalizeLinkPreview(input: AdminSettingsInput, current: StoredSettings): LinkPreviewKib {
  const field = (value: number | undefined, key: keyof LinkPreviewKib, limit: NumberLimit, code: AdminRefusalCode, label: string) => {
    const chosen = value ?? current.linkPreview[key] ?? DEFAULT_LINK_PREVIEW_KIB[key];
    return boundedInteger(chosen, limit, code, `${label} must be between ${limit.min} and ${limit.max} KiB`);
  };
  const linkPreview = {
    imageKib: field(
      input.linkPreviewImageKib,
      "imageKib",
      SETTING_LIMITS.linkPreviewImageKib,
      "INVALID_LINK_PREVIEW_IMAGE_SIZE",
      "Image size",
    ),
    clickImageKib: field(
      input.linkPreviewClickImageKib,
      "clickImageKib",
      SETTING_LIMITS.linkPreviewClickImageKib,
      "INVALID_LINK_PREVIEW_CLICK_IMAGE_SIZE",
      "Image size on request",
    ),
    svgKib: field(input.linkPreviewSvgKib, "svgKib", SETTING_LIMITS.linkPreviewSvgKib, "INVALID_LINK_PREVIEW_SVG_SIZE", "SVG size"),
    cacheKib: field(
      input.linkPreviewCacheKib,
      "cacheKib",
      SETTING_LIMITS.linkPreviewCacheKib,
      "INVALID_LINK_PREVIEW_CACHE_SIZE",
      "Preview cache",
    ),
  };
  // An image that is loaded on request is by definition larger than one that comes with the card.
  if (linkPreview.clickImageKib < linkPreview.imageKib) {
    throw new AdminInputError("INVALID_LINK_PREVIEW_CLICK_IMAGE_SIZE", "The size on request must not be smaller than the inline size");
  }
  return linkPreview;
}

export function normalizeRelayNodes(inputs: RelayNodeInput[], existing: PersistedRelayNode[], masterSecret: Buffer): PersistedRelayNode[] {
  if (!Array.isArray(inputs) || inputs.length > MAX_RELAY_NODES) {
    throw new AdminInputError("INVALID_RELAY_NODES", `At most ${MAX_RELAY_NODES} relay nodes may be configured`);
  }
  const current = new Map(existing.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const now = new Date().toISOString();
  return inputs.map((input) => {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const targetText = typeof input.target === "string" ? input.target.trim() : "";
    if (!name || name.length > TEXT_LIMITS.relayName) {
      throw new AdminInputError("INVALID_RELAY_NAME", `Relay name must contain 1 to ${TEXT_LIMITS.relayName} characters`);
    }
    if (!targetText || targetText.length > TEXT_LIMITS.relayTarget)
      throw new AdminInputError("INVALID_RELAY_TARGET", "Relay target is invalid");
    let target: TeamSpeakTarget;
    try {
      target = parseTeamSpeakTarget(targetText, DEFAULT_ACCELERATION_RELAY_PORT);
    } catch {
      throw new AdminInputError("INVALID_RELAY_TARGET", "Relay target is invalid");
    }
    const id =
      typeof input.id === "string" && /^relay-[a-z0-9-]{1,100}$/i.test(input.id) ? input.id : `relay-${randomBytes(8).toString("hex")}`;
    if (seen.has(id)) throw new AdminInputError("INVALID_RELAY_ID", "Relay id must be unique");
    seen.add(id);
    const previous = current.get(id);
    const tokenAction = input.tokenAction ?? (input.token === undefined ? "keep" : "replace");
    let tokenEncrypted = previous?.tokenEncrypted ?? null;
    if (tokenAction === "remove") tokenEncrypted = null;
    if (tokenAction === "replace") {
      const token = typeof input.token === "string" ? input.token.trim() : "";
      tokenEncrypted = token ? encryptSecret(token, masterSecret) : null;
    }
    if (input.enabled === true && (!tokenEncrypted || !canDecryptToken(tokenEncrypted, masterSecret))) {
      throw new AdminInputError(
        "INVALID_RELAY_TOKEN",
        `A relay token of at least ${MIN_RELAY_TOKEN_LENGTH} characters is required when the relay is enabled`,
      );
    }
    return {
      id,
      name,
      enabled: input.enabled === true,
      host: target.host,
      port: target.port,
      tokenEncrypted,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };
  });
}

function canDecryptToken(encrypted: string, masterSecret: Buffer): boolean {
  try {
    return decryptSecret(encrypted, masterSecret).length >= MIN_RELAY_TOKEN_LENGTH;
  } catch {
    return false;
  }
}

export function toSettingsUpdate(settings: StoredSettings): SettingsUpdate {
  return {
    siteName: settings.siteName,
    welcomeTexts: settings.welcomeTexts,
    privacyNoticeUrl: settings.privacyNoticeUrl,
    accessMode: settings.accessMode,
    webRtcEnabled: settings.webRtcEnabled,
    webRtcUdpStart: settings.webRtcUdpStart,
    webRtcUdpEnd: settings.webRtcUdpEnd,
    identityMintMaxLevel: settings.identityMintMaxLevel,
    identityMintConcurrency: settings.identityMintConcurrency,
    identityMintQueueDepth: settings.identityMintQueueDepth,
    retention: settings.retention,
    linkPreview: settings.linkPreview,
  };
}
