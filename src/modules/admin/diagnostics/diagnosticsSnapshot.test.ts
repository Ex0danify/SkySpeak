import { describe, expect, it } from "vitest";
import { useDatabaseFixture } from "../../../../test/support/database.js";
import { collectDiagnosticsSnapshot } from "./diagnosticsSnapshot.js";

const fixture = useDatabaseFixture();

function failedConnection(database: ReturnType<typeof fixture.open>, id: string, reason: string): void {
  database.beginConnection({
    id,
    nickname: id,
    clientIp: "203.0.113.9",
    target: "ts.example.org:9987",
    relayName: null,
    relayTarget: null,
    userAgent: null,
  });
  database.finishConnection(id, { reason, failureDetail: null, durationSeconds: null, audio: null });
}

describe("collectDiagnosticsSnapshot", () => {
  it("reads a server without its password and a relay node without its token", () => {
    const database = fixture.open();
    database.addServer({ id: "server-1", name: "Clan", host: "ts.example.org", port: 9987, passwordEncrypted: "v1.ciphertext" });
    database.replaceRelayNodes([
      { id: "relay-1", name: "Edge", enabled: true, host: "relay.example.org", port: 4000, tokenEncrypted: "v1.token" },
    ]);
    const snapshot = collectDiagnosticsSnapshot(database);
    expect(snapshot.servers.find((server) => server.name === "Clan")).toEqual({
      name: "Clan",
      host: "ts.example.org",
      port: 9987,
      hasPassword: true,
      lastTestAt: null,
      lastTestLatencyMs: null,
      lastTestError: null,
    });
    expect(snapshot.relayNodes).toEqual([{ name: "Edge", enabled: true, host: "relay.example.org", port: 4000, hasToken: true }]);
    expect(JSON.stringify(snapshot)).not.toMatch(/ciphertext|v1\.token/);
    expect(snapshot.schemaVersion).toBe(database.schemaVersion);
  });

  it("counts the invites of every status", () => {
    const snapshot = collectDiagnosticsSnapshot(fixture.open());
    expect(snapshot.invites).toEqual({ active: 0, expired: 0, exhausted: 0, revoked: 0 });
  });

  it("caps the history at the newest failures and events, newest first", () => {
    const database = fixture.open();
    for (let index = 0; index < 350; index += 1) failedConnection(database, `w-${String(index).padStart(3, "0")}`, "TIMEOUT");
    for (let index = 0; index < 250; index += 1) database.addAudit("SERVER_ADDED", { name: `Seed ${index}`, target: "h:1" });
    database.addAudit("SERVER_UNAVAILABLE", { id: "x", name: "Main", code: "TIMEOUT" });
    const snapshot = collectDiagnosticsSnapshot(database);
    expect(snapshot.connections).toHaveLength(300);
    expect(snapshot.connections[0]?.id).toBe("w-349");
    expect(snapshot.events).toHaveLength(200);
    expect(snapshot.events[0]?.event).toBe("SERVER_UNAVAILABLE");
    const ids = snapshot.events.map((event) => event.id);
    expect(ids).toEqual([...ids].sort((left, right) => right - left));
  });
});
