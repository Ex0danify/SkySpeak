import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_REFUSAL_CODES } from "./adminCodes.js";

const ADMIN_MODULE = new URL("../../modules/admin/", import.meta.url);

function adminSources(): string {
  return readdirSync(ADMIN_MODULE, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts") && !path.endsWith(".test.ts"))
    .map((path) => readFileSync(new URL(path, ADMIN_MODULE), "utf8"))
    .join("\n");
}

describe("admin refusal codes", () => {
  it("lists every code once, in upper snake case", () => {
    expect(new Set(ADMIN_REFUSAL_CODES).size).toBe(ADMIN_REFUSAL_CODES.length);
    for (const code of ADMIN_REFUSAL_CODES) expect(code).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
  });

  // The other direction, a refusal with a code the list lacks, fails to compile.
  it("has no code that the admin module never sends", () => {
    const sources = adminSources();
    expect(ADMIN_REFUSAL_CODES.filter((code) => !sources.includes(`"${code}"`))).toEqual([]);
  });
});
