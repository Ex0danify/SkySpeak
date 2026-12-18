import { describe, expect, it } from "vitest";
import { useDatabaseFixture } from "../../../test/support/database.js";
import { AdminRecordsService } from "./adminRecordsService.js";

const fixture = useDatabaseFixture();

function setup() {
  const database = fixture.open();
  return { database, records: new AdminRecordsService(database) };
}

describe("AdminRecordsService", () => {
  it("writes one audit entry for each sign-in and session action", () => {
    const { records } = setup();
    records.recordLoginFailed("mallory", "203.0.113.9");
    records.recordLoginSucceeded("198.51.100.4");
    records.recordLogout("198.51.100.4");
    records.recordSessionTerminated({ id: "w-1", nickname: "alice", target: "ts.example.org:9987", ip: "198.51.100.4" });
    const events = records.listAudit({ limit: 10, offset: 0 }).events;
    expect(events.map((entry) => entry.event)).toEqual([
      "ADMIN_SESSION_TERMINATED",
      "ADMIN_LOGOUT",
      "ADMIN_LOGIN_SUCCEEDED",
      "ADMIN_LOGIN_FAILED",
    ]);
    expect(events[0]?.details).toEqual({ id: "w-1", nickname: "alice", target: "ts.example.org:9987", ip: "198.51.100.4" });
    expect(events[3]?.details).toEqual({ username: "mallory", ip: "203.0.113.9" });
  });

  it("exports a copy of the database and audits it once", () => {
    const { records } = setup();
    const backup = records.exportBackup("198.51.100.4");
    expect(backup.subarray(0, 15).toString()).toBe("SQLite format 3");
    const events = records.listAudit({ limit: 10, offset: 0 }).events;
    expect(events.map((entry) => entry.event)).toEqual(["ADMIN_BACKUP_EXPORTED"]);
    expect(events[0]?.details).toEqual({ ip: "198.51.100.4" });
  });

  it("does not audit a backup that could not be made", () => {
    const { database, records } = setup();
    const events = () => records.listAudit({ limit: 10, offset: 0 }).events;
    database.exportBackup = () => {
      throw new Error("disk full");
    };
    expect(() => records.exportBackup("198.51.100.4")).toThrow("disk full");
    expect(events()).toEqual([]);
  });

  it("lists connections with what the browser says about itself", () => {
    const { database, records } = setup();
    database.beginConnection({
      id: "w-1",
      nickname: "alice",
      clientIp: "203.0.113.9",
      target: "ts.example.org:9987",
      relayName: null,
      relayTarget: null,
      userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
    });
    const { records: listed, total } = records.listConnections({ limit: 10, offset: 0 });
    expect(total).toBe(1);
    expect(listed[0]).toMatchObject({ id: "w-1", client: { browser: "Firefox", os: "Linux" } });
  });

  it("reports the schema version and the session epoch of the database", () => {
    const { database, records } = setup();
    expect(records.schemaVersion).toBe(database.schemaVersion);
    expect(records.sessionEpoch()).toBe(database.getAdminSessionEpoch());
  });

  it("hands out a snapshot of the same database", () => {
    const { records } = setup();
    expect(records.diagnosticsSnapshot().schemaVersion).toBe(records.schemaVersion);
  });
});
