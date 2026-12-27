import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { useDatabaseFixture } from "../../../test/support/database.js";
import { DATABASE_SCHEMA_VERSION } from "./database.js";

const fx = useDatabaseFixture();

/** A schema 18 file whose event log holds one row of each event, in this order. */
function createSchema18Database(file: string, events: string[]): void {
  fx.open().close();
  const raw = new DatabaseSync(file);
  const insert = raw.prepare("INSERT INTO audit_events (event, details_json, created_at) VALUES (?, '{}', '2026-11-20T00:00:00.000Z')");
  for (const event of events) insert.run(event);
  raw.exec("PRAGMA user_version = 18");
  raw.close();
}

describe("schema 19 migration (event names)", () => {
  it("is the current schema", () => {
    expect(DATABASE_SCHEMA_VERSION).toBe(19);
  });

  it("drops the rows of events that are gone and keeps the others with their ids", () => {
    createSchema18Database(fx.path, [
      "ADMIN_LOGIN_FAILED",
      "ADMIN_SKIN_INSTALLED",
      "TS_ADMIN_ACTION_SUCCEEDED",
      "SERVER_UNAVAILABLE",
      "ADMIN_UPDATE_STARTED",
      "INVITE_CREATED",
    ]);
    const database = fx.open();
    expect(database.schemaVersion).toBe(DATABASE_SCHEMA_VERSION);
    expect(database.listAudit({ limit: 50, offset: 0 }).events.map(({ id, event }) => ({ id, event }))).toEqual([
      { id: 6, event: "INVITE_CREATED" },
      { id: 4, event: "SERVER_UNAVAILABLE" },
      { id: 1, event: "ADMIN_LOGIN_FAILED" },
    ]);
  });
});
