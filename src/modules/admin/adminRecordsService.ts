import type { AuditEntry, AuditQuery } from "../../infra/persistence/auditRepository.js";
import type { ConnectionQuery } from "../../infra/persistence/connectionRepository.js";
import type { GatewayDatabase } from "../../infra/persistence/database.js";
import { withClient, type ConnectionView } from "./clientInfo.js";
import { collectDiagnosticsSnapshot, type DiagnosticsSnapshot } from "./diagnostics/diagnosticsSnapshot.js";

/** What the console shows of the gateway's own history, and the audit entries of its sign-in and session actions. */
export class AdminRecordsService {
  constructor(private readonly database: GatewayDatabase) {}

  get schemaVersion(): number {
    return this.database.schemaVersion;
  }

  /** Changes when the account is reset, so sessions from before it stop counting. */
  sessionEpoch(): string {
    return this.database.getAdminSessionEpoch();
  }

  listAudit(query: AuditQuery): { events: AuditEntry[]; total: number } {
    return this.database.listAudit(query);
  }

  listConnections(query: ConnectionQuery): { records: ConnectionView[]; total: number } {
    const { records, total } = this.database.listConnections(query);
    return { records: records.map(withClient), total };
  }

  diagnosticsSnapshot(): DiagnosticsSnapshot {
    return collectDiagnosticsSnapshot(this.database);
  }

  /** A copy of the whole database. Only a copy that was made is audited. */
  exportBackup(ip: string): Buffer {
    const backup = this.database.exportBackup();
    this.database.addAudit("ADMIN_BACKUP_EXPORTED", { ip });
    return backup;
  }

  recordLoginFailed(username: string, ip: string): void {
    this.database.addAudit("ADMIN_LOGIN_FAILED", { username, ip });
  }

  recordLoginSucceeded(ip: string): void {
    this.database.addAudit("ADMIN_LOGIN_SUCCEEDED", { ip });
  }

  recordLogout(ip: string): void {
    this.database.addAudit("ADMIN_LOGOUT", { ip });
  }

  recordSessionTerminated(details: { id: string; nickname?: string; target?: string; ip: string }): void {
    this.database.addAudit("ADMIN_SESSION_TERMINATED", details);
  }
}
