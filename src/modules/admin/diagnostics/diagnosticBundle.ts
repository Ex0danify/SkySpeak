import { existsSync, statSync } from "node:fs";
import os from "node:os";
import { zipSync, strToU8 } from "fflate";
import { APP_NAME } from "../../../shared/brand.js";
import { MAX_ACTIVE_SESSIONS } from "../../../shared/constants.js";
import type { AuditEntry } from "../../../infra/persistence/auditRepository.js";
import type { AdminSessionSummary } from "../../voice/index.js";
import type { AdminOverview } from "../../../protocol/http/index.js";
import type { ConnectionView } from "../clientInfo.js";
import type { DiagnosticsSnapshot } from "./diagnosticsSnapshot.js";
import { readLogTail } from "./logTail.js";
import { Pseudonyms } from "./pseudonyms.js";
import { redact } from "./redactor.js";

/** Bumped whenever a file of the bundle changes its shape, so a report says which shape it has. */
export const BUNDLE_FORMAT = 1;

const SUMMARY_PROBLEMS = 10;

/** Which optional settings the operator has made, the values themselves stay out of the bundle. */
export interface BundleConfigured {
  nodeEnv?: string;
  screenShareIceServers: boolean;
  webrtcStunServers: boolean;
}

export interface BundleRuntime {
  host?: string;
  port?: number;
  tls: boolean;
  logDir?: string;
  configured: BundleConfigured;
}

export interface BundleInput {
  snapshot: DiagnosticsSnapshot;
  overview: AdminOverview;
  version: string;
  runtime: BundleRuntime;
  trustProxy: boolean;
  liveSessions: AdminSessionSummary[];
  createdSessions: number;
  /** What the download request itself shows of the browser and of a proxy in front. */
  requester?: { userAgent?: string; forwardedFor: boolean };
  now?: Date;
}

/** The files of the diagnostic bundle, redacted. Names in one file are the same labels in every other. */
export function buildBundleFiles(input: BundleInput): Record<string, string> {
  const pseudonyms = new Pseudonyms();
  const { snapshot } = input;
  const { connections, events } = snapshot;
  const generatedAt = (input.now ?? new Date()).toISOString();

  // Registered before anything is written, so a message mentioning a guest is scrubbed wherever it comes first.
  for (const event of events) if (typeof event.details.username === "string") pseudonyms.user(event.details.username);
  for (const record of connections) {
    pseudonyms.nickname(record.nickname);
    pseudonyms.ip(record.clientIp);
    pseudonyms.target(record.target);
  }
  for (const server of snapshot.servers) pseudonyms.host(server.host);
  for (const node of snapshot.relayNodes) pseudonyms.host(node.host);

  const clean = (value: unknown) => redact(pseudonyms, value);
  const json = (value: unknown) => `${JSON.stringify(clean(value), null, 2)}\n`;

  const servers = snapshot.servers.map(({ name, ...server }) => ({ serverName: name, ...server }));

  const files: Record<string, string> = {
    "summary.json": json(summary(input, generatedAt, connections, events)),
    "environment.json": json(environment(input)),
    "config.json": json(config(snapshot)),
    "servers.json": json(servers),
    "sessions.json": json({ live: input.liveSessions, history: connections.map(withoutUserAgent) }),
    "events.json": json(events),
  };
  files["log-tail.ndjson"] = `${readLogTail(input.runtime.logDir, pseudonyms)}\n`;
  files["README.txt"] = readme(generatedAt, input.version, Object.keys(files));
  return files;
}

export function zipBundle(files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])), { level: 6 });
}

// The raw string can be rare enough to point at one device, and the bundle ends up in a public issue. The browser it names stays.
function withoutUserAgent({ userAgent: _userAgent, ...record }: ConnectionView) {
  return record;
}

function summary(input: BundleInput, generatedAt: string, connections: ConnectionView[], events: AuditEntry[]) {
  const countBy = <T>(items: T[], key: (item: T) => string | null) => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      const name = key(item);
      if (name) counts[name] = (counts[name] ?? 0) + 1;
    }
    return counts;
  };
  return {
    bundleFormat: BUNDLE_FORMAT,
    generatedAt,
    redaction: "pseudonymized",
    gateway: { ...input.overview.gateway, version: input.version },
    sessions: { ...input.overview.sessions, created: input.createdSessions, limit: MAX_ACTIVE_SESSIONS },
    servers: input.overview.servers.map(({ name, status, lastTestAt, latencyMs, lastError }) => ({
      name,
      status,
      lastTestAt,
      latencyMs,
      lastError,
    })),
    connections: {
      included: connections.length,
      byStatus: countBy(connections, (record) => record.status),
      byReason: countBy(connections, (record) => record.reason),
      byBrowser: countBy(connections, (record) => (record.userAgent ? (record.client?.browser ?? "unknown") : null)),
    },
    events: { included: events.length, bySeverity: countBy(events, (event) => event.severity) },
    latestProblems: events.filter((event) => event.severity !== "info").slice(0, SUMMARY_PROBLEMS),
  };
}

function environment(input: BundleInput) {
  const memory = process.memoryUsage();
  return {
    version: input.version,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    container: existsSync("/.dockerenv"),
    cpuCount: os.cpus().length,
    loadAverage: os.loadavg(),
    totalMemoryBytes: os.totalmem(),
    freeMemoryBytes: os.freemem(),
    processMemoryBytes: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal, external: memory.external },
    processUptimeSeconds: Math.floor(process.uptime()),
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    nodeEnv: input.runtime.configured.nodeEnv ?? null,
    listen: { host: input.runtime.host ?? null, port: input.runtime.port ?? null, tls: input.runtime.tls },
    // A proxy in front with trustProxy off shows every guest as the proxy's address.
    proxy: { trustProxy: input.trustProxy, forwardedForOnThisRequest: input.requester?.forwardedFor ?? false },
    screenShareIceServersSet: input.runtime.configured.screenShareIceServers,
    webrtcStunServersSet: input.runtime.configured.webrtcStunServers,
    adminBrowser: input.requester?.userAgent ?? null,
    database: { schemaVersion: input.snapshot.schemaVersion },
    logDirectoryPresent: Boolean(input.runtime.logDir && existsSync(input.runtime.logDir) && statSync(input.runtime.logDir).isDirectory()),
  };
}

function config({ settings, servers, relayNodes, invites }: DiagnosticsSnapshot) {
  return {
    siteName: settings.siteName,
    accessMode: settings.accessMode,
    welcomeTextLanguages: Object.keys(settings.welcomeTexts),
    webRtc: { enabled: settings.webRtcEnabled, udpStart: settings.webRtcUdpStart, udpEnd: settings.webRtcUdpEnd },
    identityMint: {
      maxLevel: settings.identityMintMaxLevel,
      concurrency: settings.identityMintConcurrency,
      queueDepth: settings.identityMintQueueDepth,
    },
    retention: settings.retention,
    linkPreview: settings.linkPreview,
    updatedAt: settings.updatedAt,
    serverCount: servers.length,
    relayNodes: relayNodes.map(({ name, ...node }) => ({ relayName: name, ...node })),
    invites,
  };
}

function readme(generatedAt: string, version: string, files: string[]): string {
  return [
    `${APP_NAME} diagnostic bundle, format ${BUNDLE_FORMAT}`,
    `${APP_NAME} ${version}, created ${generatedAt}`,
    "",
    "Attach this file to the GitHub issue.",
    "",
    "Addresses, nicknames, user names, TeamSpeak client ids, server and relay names and host names are replaced by labels",
    "(ip-1/public, guest-2, host-3.org). A label is the same in every file of this bundle. Passwords, tokens and the admin",
    "account are not part of it. Sessions name the browser (Firefox 140, Android), not the raw user agent. Free text is",
    "scrubbed of addresses, e-mail addresses and home folders, but please have a look before you post it. This is not the",
    "database backup, that file holds everything and is not for issues.",
    "",
    "Files:",
    ...files.map((name) => `  ${name}`),
    "",
  ].join("\n");
}
