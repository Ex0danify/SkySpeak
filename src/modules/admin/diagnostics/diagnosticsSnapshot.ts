import type { AuditEntry } from "../../../infra/persistence/auditRepository.js";
import type { GatewayDatabase, PersistedSettings } from "../../../infra/persistence/database.js";
import type { ManagedInviteStatus } from "../../../infra/persistence/managedInviteRepository.js";
import { withClient, type ConnectionView } from "../clientInfo.js";
import { coalesceSettingsChanges } from "./coalesceEvents.js";

const PAGE = 100;
const FAILED_CONNECTION_PAGES = 3;
const RECENT_CONNECTION_PAGES = 2;
const PROBLEM_EVENT_PAGES = 3;
const RECENT_EVENT_PAGES = 2;

const INVITE_STATUSES: readonly ManagedInviteStatus[] = ["active", "expired", "exhausted", "revoked"];

/** A configured server as the bundle may see it: whether a password is set, never the password. */
export interface SnapshotServer {
  name: string;
  host: string;
  port: number;
  hasPassword: boolean;
  lastTestAt: string | null;
  lastTestLatencyMs: number | null;
  lastTestError: string | null;
}

export interface SnapshotRelayNode {
  name: string;
  enabled: boolean;
  host: string;
  port: number;
  hasToken: boolean;
}

/** What the diagnostic bundle is built from, read once so the bundle itself never touches the database. */
export interface DiagnosticsSnapshot {
  schemaVersion: number;
  settings: PersistedSettings;
  servers: SnapshotServer[];
  relayNodes: SnapshotRelayNode[];
  connections: ConnectionView[];
  events: AuditEntry[];
  invites: Record<ManagedInviteStatus, number>;
}

export function collectDiagnosticsSnapshot(database: GatewayDatabase): DiagnosticsSnapshot {
  return {
    schemaVersion: database.schemaVersion,
    settings: database.getSettings(),
    servers: database.listServers().map((server) => ({
      name: server.name,
      host: server.host,
      port: server.port,
      hasPassword: Boolean(server.passwordEncrypted),
      lastTestAt: server.lastTestAt,
      lastTestLatencyMs: server.lastTestLatencyMs,
      lastTestError: server.lastTestError,
    })),
    relayNodes: database.listRelayNodes().map((node) => ({
      name: node.name,
      enabled: node.enabled,
      host: node.host,
      port: node.port,
      hasToken: Boolean(node.tokenEncrypted),
    })),
    connections: collectConnections(database),
    events: collectEvents(database),
    invites: Object.fromEntries(INVITE_STATUSES.map((status) => [status, database.countManagedInvites(status)])) as Record<
      ManagedInviteStatus,
      number
    >,
  };
}

/** Every failed session in the retention window up to a cap, plus the newest of the rest. */
function collectConnections(database: GatewayDatabase): ConnectionView[] {
  const byId = new Map<string, ConnectionView>();
  for (const [statuses, pages] of [
    [["failed"], FAILED_CONNECTION_PAGES],
    [undefined, RECENT_CONNECTION_PAGES],
  ] as const) {
    for (let page = 0; page < pages; page += 1) {
      const { records, total } = database.listConnections({ limit: PAGE, offset: page * PAGE, statuses });
      for (const record of records) byId.set(record.id, withClient(record));
      if ((page + 1) * PAGE >= total) break;
    }
  }
  return [...byId.values()].sort((left, right) => right.startedAt.localeCompare(left.startedAt));
}

/** Every warning and error up to a cap, plus the newest events of any kind for the lead-up. */
function collectEvents(database: GatewayDatabase): AuditEntry[] {
  const byId = new Map<number, AuditEntry>();
  for (const [severities, pages] of [
    [["warning", "error"] as const, PROBLEM_EVENT_PAGES],
    [undefined, RECENT_EVENT_PAGES],
  ] as const) {
    for (let page = 0; page < pages; page += 1) {
      const { events, total } = database.listAudit({ limit: PAGE, offset: page * PAGE, severities: severities && [...severities] });
      for (const event of events) byId.set(event.id, event);
      if ((page + 1) * PAGE >= total) break;
    }
  }
  return coalesceSettingsChanges([...byId.values()].sort((left, right) => right.id - left.id));
}
