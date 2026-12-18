import { describe, expect, it } from "vitest";
import { MAX_ACTIVE_SESSIONS } from "../../../shared/constants.js";
import { buildDiagnostics } from "./adminDiagnostics.js";

const SERVERS = [
  {
    id: "server-1",
    name: "Main",
    target: "ts.example.org:9987",
    status: "reachable" as const,
    lastTestAt: "2026-10-28T09:00:00.000Z",
    latencyMs: 31,
    lastError: null,
  },
];

describe("buildDiagnostics", () => {
  it("states the gateway, the sessions and the schema, and passes the servers on as they are", () => {
    const diagnostics = buildDiagnostics({
      overview: {
        gateway: { status: "running", version: "ignored", uptimeSeconds: 90 },
        servers: SERVERS,
        sessions: { active: 1, peak: 2, limit: 5 },
        invites: { active: 0 },
      },
      version: "1.2.3",
      sessions: { active: 1, peak: 2, created: 7 },
      schemaVersion: 9,
      now: new Date("2026-10-28T10:00:00Z"),
    });
    expect(diagnostics).toEqual({
      generatedAt: "2026-10-28T10:00:00.000Z",
      gateway: { version: "1.2.3", uptimeSeconds: 90, node: process.version, platform: process.platform, arch: process.arch },
      sessions: { active: 1, peak: 2, created: 7, limit: MAX_ACTIVE_SESSIONS },
      servers: SERVERS,
      database: { schemaVersion: 9 },
    });
  });
});
