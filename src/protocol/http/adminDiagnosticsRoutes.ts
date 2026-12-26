/** A configured server as the overview shows it, from its last test. */
export interface AdminOverviewServer {
  id: string;
  name: string;
  target: string;
  status: "reachable" | "unreachable" | "unknown";
  lastTestAt: string | null;
  latencyMs: number | null;
  lastError: string | null;
}

/** `GET /api/admin/overview`. */
export interface AdminOverview {
  gateway: { status: "running"; version: string; uptimeSeconds: number };
  servers: AdminOverviewServer[];
  sessions: { active: number; peak: number; limit: number };
  invites: { active: number };
}

/** `GET /api/admin/diagnostics`, the runtime facts. The bundle and the backup are downloads, not JSON. */
export interface AdminDiagnostics {
  generatedAt: string;
  gateway: { version: string; uptimeSeconds: number; node: string; platform: string; arch: string };
  /** `created` counts every session since the gateway started. */
  sessions: { active: number; peak: number; created: number; limit: number };
  servers: AdminOverviewServer[];
  database: { schemaVersion: number };
}

/** Every event the gateway writes to the event log. */
export const ADMIN_EVENT_NAMES = [
  "ADMIN_LOGIN_SUCCEEDED",
  "ADMIN_LOGIN_FAILED",
  "ADMIN_LOGOUT",
  "ADMIN_PASSWORD_CHANGED",
  "ADMIN_PASSWORD_RESET",
  "ADMIN_SESSION_TERMINATED",
  "SETTINGS_CHANGED",
  "SERVER_ADDED",
  "SERVER_UPDATED",
  "SERVER_REMOVED",
  "SERVERS_REORDERED",
  "INVITE_CREATED",
  "INVITE_CONSUMED",
  "INVITE_REVOKED",
  "SERVER_AVAILABLE",
  "SERVER_UNAVAILABLE",
  "SESSION_CONNECTED",
  "SESSION_CONNECT_FAILED",
  "SESSION_ENDED",
  "GATEWAY_STARTED",
  "GATEWAY_STOPPED",
  "GATEWAY_ERROR",
  "CAPACITY_REACHED",
  "ADMIN_INITIALIZED",
  "ADMIN_BACKUP_EXPORTED",
] as const;
export const ADMIN_EVENT_CATEGORIES = ["auth", "config", "invites", "availability", "sessions", "system"] as const;
export const ADMIN_EVENT_SEVERITIES = ["info", "warning", "error"] as const;

export type AdminEventName = (typeof ADMIN_EVENT_NAMES)[number];
export type AdminEventCategory = (typeof ADMIN_EVENT_CATEGORIES)[number];
export type AdminEventSeverity = (typeof ADMIN_EVENT_SEVERITIES)[number];

const EVENT_NAMES: ReadonlySet<string> = new Set(ADMIN_EVENT_NAMES);

/** Rows written by an older gateway can carry a name that is gone since. */
export function isAdminEventName(name: string): name is AdminEventName {
  return EVENT_NAMES.has(name);
}

/** An event log entry. The details depend on the event. */
export interface AdminEvent {
  id: number;
  /** A string, not an `AdminEventName`, because old rows keep the name they were written with. */
  event: string;
  category: AdminEventCategory;
  severity: AdminEventSeverity;
  details: Record<string, unknown>;
  createdAt: string;
}

/** `GET /api/admin/audit?limit=&offset=&categories=&severities=&since=&q=`, one page and the count of all that match. */
export interface AdminEvents {
  events: AdminEvent[];
  total: number;
}

/** How the selected WebRTC path looked when the session ended. */
export interface AdminConnectionIce {
  state: string;
  localType: string | null;
  remoteType: string | null;
  protocol: string | null;
  rttMs: number | null;
  connectMs: number | null;
}

/** Where audio stalled or got lost between the browser, the gateway and TeamSpeak. */
export interface AdminConnectionAudioPath {
  transport: "webrtc" | "websocket";
  uplinkFrames: number;
  uplinkMaxGapMs: number;
  downlinkFrames: number;
  downlinkMaxGapMs: number;
  queueUnderruns: number;
  lateTicks: number;
  decodeErrors: number;
  ice: AdminConnectionIce | null;
}

export interface AdminConnectionAudio {
  talkSeconds: number;
  framesSent: number;
  framesReceived: number;
  droppedFrames: number;
  sendErrors: number;
  /** Null on a record from before the path was kept. */
  path: AdminConnectionAudioPath | null;
}

/** What the user agent says about the guest's browser. */
export interface AdminConnectionClient {
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
  osVersion: string | null;
  /** desktop, mobile, tablet or tv. */
  platform: string | null;
  engine: string | null;
}

/** One session in the connection history. */
export interface AdminConnectionRecord {
  id: string;
  nickname: string;
  clientIp: string;
  target: string;
  relayName: string | null;
  relayTarget: string | null;
  startedAt: string;
  connectedAt: string | null;
  disconnectedAt: string | null;
  durationSeconds: number | null;
  status: "active" | "connecting" | "disconnected" | "failed";
  reason: string | null;
  failureDetail: string | null;
  audio: AdminConnectionAudio | null;
  /** As the voice socket reported it. */
  userAgent: string | null;
  client: AdminConnectionClient | null;
}

/** `GET /api/admin/connections?limit=&offset=&statuses=&q=`, one page and the count of all that match. */
export interface AdminConnections {
  records: AdminConnectionRecord[];
  total: number;
}
