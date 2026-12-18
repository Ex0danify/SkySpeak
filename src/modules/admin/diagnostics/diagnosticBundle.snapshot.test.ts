import { describe, expect, it } from "vitest";
import { buildBundleFiles } from "./diagnosticBundle.js";
import type { DiagnosticsSnapshot } from "./diagnosticsSnapshot.js";

const SNAPSHOT: DiagnosticsSnapshot = {
  schemaVersion: 7,
  settings: {
    siteName: "Clan",
    welcomeTexts: { en: "Hello", de: "Hallo" },
    privacyNoticeUrl: "",
    accessMode: "fixed",
    webRtcEnabled: true,
    webRtcUdpStart: 40000,
    webRtcUdpEnd: 40100,
    identityMintMaxLevel: 8,
    identityMintConcurrency: 1,
    identityMintQueueDepth: 4,
    retention: { eventLog: { days: 90, maxRows: 5000 }, connections: { days: 30, maxRows: 10_000 }, logs: { days: 30 } },
    linkPreview: { imageKib: 512, clickImageKib: 4096, svgKib: 128, cacheKib: 8192 },
    updatedAt: "2026-10-28T09:00:00.000Z",
  },
  servers: [
    {
      name: "Clan Server",
      host: "ts.clan.example.org",
      port: 9987,
      hasPassword: true,
      lastTestAt: null,
      lastTestLatencyMs: null,
      lastTestError: null,
    },
  ],
  relayNodes: [{ name: "Edge", enabled: true, host: "relay.clan.example.org", port: 4000, hasToken: false }],
  connections: [],
  events: [],
  invites: { active: 2, expired: 1, exhausted: 0, revoked: 3 },
};

describe("buildBundleFiles from a snapshot", () => {
  it("needs nothing but the snapshot and the request, and labels the hosts it names", () => {
    const files = buildBundleFiles({
      snapshot: SNAPSHOT,
      overview: {
        gateway: { status: "running", version: "1.2.3", uptimeSeconds: 1 },
        servers: [],
        sessions: { active: 0, peak: 0, limit: 100 },
        invites: { active: 2 },
      },
      version: "1.2.3",
      runtime: { tls: false, configured: { screenShareIceServers: false, webrtcStunServers: false } },
      trustProxy: false,
      liveSessions: [],
      createdSessions: 0,
    });
    const everything = Object.values(files).join("\n");
    expect(everything).not.toMatch(/clan\.example|Clan Server|Edge/);
    expect(JSON.parse(files["servers.json"]!)).toEqual([expect.objectContaining({ host: "host-1.org", port: 9987, hasPassword: true })]);
    const config = JSON.parse(files["config.json"]!);
    expect(config).toMatchObject({ serverCount: 1, invites: { active: 2, expired: 1, exhausted: 0, revoked: 3 } });
    expect(config.relayNodes).toEqual([expect.objectContaining({ enabled: true, port: 4000, hasToken: false })]);
    expect(JSON.parse(files["environment.json"]!).database).toEqual({ schemaVersion: 7 });
  });
});
