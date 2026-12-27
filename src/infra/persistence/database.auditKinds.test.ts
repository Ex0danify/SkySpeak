import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { useDatabaseFixture } from "../../../test/support/database.js";
import { createSchema13Database } from "../../../test/support/schema13Database.js";
import { ADMIN_EVENT_CATEGORIES, ADMIN_EVENT_SEVERITIES } from "../../protocol/http/index.js";

const fx = useDatabaseFixture();

/** The values the CHECK of a column of the event log allows, as the schema on disk states them. */
function allowedValues(file: string, column: "category" | "severity"): string[] {
  const raw = new DatabaseSync(file);
  try {
    const { sql } = raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'audit_events'").get() as { sql: string };
    const list = new RegExp(String.raw`CHECK \(${column} IN \(([^)]*)\)\)`).exec(sql)?.[1] ?? "";
    return [...list.matchAll(/'([^']*)'/g)].map((match) => match[1]!);
  } finally {
    raw.close();
  }
}

// A category the code knows but the schema refuses would only fail when the first such row is written.
function expectSharedKinds(file: string): void {
  expect(allowedValues(file, "category")).toEqual([...ADMIN_EVENT_CATEGORIES]);
  expect(allowedValues(file, "severity")).toEqual([...ADMIN_EVENT_SEVERITIES]);
}

describe("event log columns and the shared categories and severities", () => {
  it("agree in a fresh database", () => {
    fx.open().close();
    expectSharedKinds(fx.path);
  });

  it("agree in an upgraded database", () => {
    const file = join(fx.dir, "v13", "gateway.db");
    createSchema13Database(file);
    fx.open(file).close();
    expectSharedKinds(file);
  });
});
