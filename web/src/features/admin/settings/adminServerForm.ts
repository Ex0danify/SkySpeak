import { LANGUAGES, type Language } from "@/shared/i18n/languages.js";
import { APP_NAME } from "@/shared/lib/brand";
import { randomHex } from "@/shared/lib/randomId";
import { SETTING_LIMITS, type AdminHostPing, type AdminRelayNode, type AdminSettings } from "@protocol/http";

export type AccessMode = "fixed" | "open";
export type HostPing = AdminHostPing;
/** A connection test as the dialog shows it, or the code it was refused with. */
export interface ProbeState {
  ok: boolean;
  latencyMs?: number | null;
  hostPing?: HostPing;
  code?: string;
  errorCode?: string;
}
export interface RelayNodeForm {
  id: string;
  name: string;
  enabled: boolean;
  target: string;
  token: string;
  tokenAction: "keep" | "replace" | "remove";
  hasToken: boolean;
}
export type WelcomeLanguage = Language;

export const DEFAULT_WELCOME_TEXTS: Record<string, string> = {
  en: "No TeamSpeak client installation required. Open your browser and join a voice channel with low-latency audio built for conversation.",
  de: "Keine Installation des TeamSpeak-Clients nötig. Öffne den Browser und tritt einem Sprachkanal bei – leichtgewichtig und mit geringer Latenz.",
};

/** The add and edit dialog of the server list. An empty id means a new server. */
export function initialServerDialog() {
  return {
    open: false,
    id: "",
    name: "",
    address: "",
    port: "9987",
    serverPassword: "",
    passwordAction: "replace" as "keep" | "replace" | "remove",
    hasPassword: false,
    saving: false,
    error: "",
  };
}

/** One option per discovered language, so adding a language file adds it to the admin form. */
export const welcomeLanguageOptions: Array<{ value: WelcomeLanguage; label: string }> = LANGUAGES.map((info) => ({
  value: info.code,
  label: info.endonym,
}));

/** The saved relay nodes as form rows, the token field empty and kept as it is. */
export function mapRelayNodes(nodes: AdminRelayNode[]): RelayNodeForm[] {
  return nodes.map((node) => ({ ...node, token: "", tokenAction: "keep" }));
}

export function createRelayNode(): RelayNodeForm {
  return {
    id: `relay-new-${Date.now().toString(36)}-${randomHex()}`,
    name: "",
    enabled: false,
    target: "",
    token: "",
    tokenAction: "replace",
    hasToken: false,
  };
}

export function initialServerForm() {
  return {
    accessMode: "fixed" as AccessMode,
    siteName: APP_NAME,
    welcomeTexts: {} as Record<string, string>,
    privacyNoticeUrl: "",
    welcomeDefaults: { ...DEFAULT_WELCOME_TEXTS },
    webRtcEnabled: false,
    webRtcUdpStart: SETTING_LIMITS.webRtcUdpStart.default,
    webRtcUdpEnd: SETTING_LIMITS.webRtcUdpEnd.default,
    identityMintMaxLevel: SETTING_LIMITS.identityMintMaxLevel.default,
    identityMintConcurrency: SETTING_LIMITS.identityMintConcurrency.default,
    identityMintQueueDepth: SETTING_LIMITS.identityMintQueueDepth.default,
    eventLogRetentionDays: SETTING_LIMITS.eventLogRetentionDays.default,
    eventLogMaxRows: SETTING_LIMITS.eventLogMaxRows.default,
    connectionRetentionDays: SETTING_LIMITS.connectionRetentionDays.default,
    connectionMaxRows: SETTING_LIMITS.connectionMaxRows.default,
    logRetentionDays: SETTING_LIMITS.logRetentionDays.default,
    linkPreviewImageKib: SETTING_LIMITS.linkPreviewImageKib.default,
    linkPreviewClickImageKib: SETTING_LIMITS.linkPreviewClickImageKib.default,
    linkPreviewSvgKib: SETTING_LIMITS.linkPreviewSvgKib.default,
    linkPreviewCacheKib: SETTING_LIMITS.linkPreviewCacheKib.default,
    relayNodes: [] as RelayNodeForm[],
  };
}

export type ServerForm = ReturnType<typeof initialServerForm>;

/** What a settings response (from GET or from the PUT that saved it) says, as a whole form, secrets cleared. The gateway's answer to a
 *  save is the truth. */
export function serverFormFromSettings(settings: AdminSettings): ServerForm {
  const { servers: _servers, updatedAt: _updatedAt, ...fields } = settings;
  return {
    ...fields,
    welcomeTexts: { ...settings.welcomeTexts },
    welcomeDefaults: { ...settings.welcomeDefaults },
    relayNodes: mapRelayNodes(settings.relayNodes),
  };
}
