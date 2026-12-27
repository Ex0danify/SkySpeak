import { SETTING_LIMITS } from "../protocol/http/index.js";

/** How long and how much of the event log, the connection records and the log files the gateway keeps, admin-configurable and persisted. */
export interface RetentionLimit {
  days: number;
  maxRows: number;
}

export interface RetentionPolicy {
  eventLog: RetentionLimit;
  connections: RetentionLimit;
  /** Log files are also capped by size, so only the age is set. */
  logs: { days: number };
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  eventLog: { days: SETTING_LIMITS.eventLogRetentionDays.default, maxRows: SETTING_LIMITS.eventLogMaxRows.default },
  connections: { days: SETTING_LIMITS.connectionRetentionDays.default, maxRows: SETTING_LIMITS.connectionMaxRows.default },
  logs: { days: SETTING_LIMITS.logRetentionDays.default },
};
