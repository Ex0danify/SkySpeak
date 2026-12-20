import { initialServerForm } from "@/features/admin/settings/adminServerForm";

/** A whole `GET /api/admin/server` answer as the gateway sends it, with `changes` over it. */
export function settingsAnswer(changes: object = {}) {
  return {
    servers: [] as never[],
    accessMode: "fixed" as "fixed" | "open",
    siteName: "SkySpeak",
    welcomeTexts: {} as Record<string, string>,
    privacyNoticeUrl: "",
    welcomeDefaults: initialServerForm().welcomeDefaults,
    webRtcEnabled: false,
    webRtcUdpStart: 40000,
    webRtcUdpEnd: 40099,
    identityMintMaxLevel: 8,
    identityMintConcurrency: 2,
    identityMintQueueDepth: 20,
    eventLogRetentionDays: 90,
    eventLogMaxRows: 5000,
    connectionRetentionDays: 30,
    connectionMaxRows: 10000,
    logRetentionDays: 30,
    linkPreviewImageKib: 1024,
    linkPreviewClickImageKib: 8192,
    linkPreviewSvgKib: 128,
    linkPreviewCacheKib: 32768,
    relayNodes: [] as never[],
    updatedAt: "2026-01-15T12:00:00.000Z",
    ...changes,
  };
}
