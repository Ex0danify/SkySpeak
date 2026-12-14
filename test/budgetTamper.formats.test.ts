import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RATCHETS, type Ratchet } from "../scripts/budget/ratchets.js";
import { findLoosened } from "../scripts/budget/tamper.js";

function ratchet(path: string): Ratchet {
  const found = RATCHETS.find((entry) => entry.path === path);
  if (!found) throw new Error(`no ratchet for ${path}`);
  return found;
}

async function loosened(path: string, before: unknown, after: unknown, renames = new Map<string, string>()) {
  const entry = ratchet(path);
  const text = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value));
  return findLoosened(entry, await entry.read(text(before)), await entry.read(text(after)), renames);
}

const SIZE = "scripts/budget/size-policy.json";
const code = { name: "code", match: ["**"], hard: 400, soft: 250 };
const size = (budget: Record<string, number>, category: object = code) => ({ categories: [category], budget });

describe("size policy", () => {
  it("accepts lower and removed entries", async () => {
    expect(await loosened(SIZE, size({ "src/a.ts": 300, "src/b.ts": 260 }), size({ "src/a.ts": 290 }))).toEqual([]);
  });

  it("rejects raised and added entries", async () => {
    expect(await loosened(SIZE, size({ "src/a.ts": 300 }), size({ "src/a.ts": 301, "src/b.ts": 260 }))).toEqual([
      `${SIZE}: src/a.ts, size budget raised from 300 to 301`,
      `${SIZE}: src/b.ts, size budget added (260)`,
    ]);
  });

  it("rejects looser limits and globs", async () => {
    const { soft: _soft, ...noSoft } = code;
    expect(await loosened(SIZE, size({}), size({}, noSoft))).toEqual([`${SIZE}: soft limit of code raised from 250 to 400`]);
    expect(await loosened(SIZE, size({}), size({}, { ...code, hard: 500 }))).toHaveLength(1);
    expect(await loosened(SIZE, size({}), size({}, { ...code, match: ["**", "src/a.ts"] }))).toHaveLength(1);
  });

  it("lets an entry follow its renamed file, without growing", async () => {
    const renames = new Map([["src/a.ts", "src/b.ts"]]);
    expect(await loosened(SIZE, size({ "src/a.ts": 300 }), size({ "src/b.ts": 300 }), renames)).toEqual([]);
    expect(await loosened(SIZE, size({ "src/a.ts": 300 }), size({ "src/b.ts": 301 }), renames)).toHaveLength(1);
  });
});

describe("other ratchets", () => {
  it("follows renames under the ratchet's own root", async () => {
    const budget = (file: string) => ({ files: { [file]: { arbitrary: 2 } } });
    const renames = new Map([["web/src/A.vue", "web/src/B.vue"]]);
    expect(await loosened("web/scripts/token-budget.json", budget("src/A.vue"), budget("src/B.vue"), renames)).toEqual([]);
  });

  it("rejects a new ignore entry and a higher count", async () => {
    const before = { files: { "a.ts": 1 } };
    const after = { files: { "a.ts": 2 }, ignore: [{ file: "b.ts", reason: "" }] };
    expect(await loosened("scripts/gateway-literals-budget.json", before, after)).toHaveLength(2);
  });

  it("rejects a higher raw control allowance", async () => {
    const budget = (max: number) => ({ entries: [{ file: "src/A.vue", pattern: "input", max }] });
    expect(await loosened("web/scripts/raw-controls-budget.json", budget(1), budget(2))).toHaveLength(1);
  });

  it("allows new keys at a dynamic call site but no new site", async () => {
    const registry = (...files: string[]) => ({ sites: files.map((file, index) => ({ file, keys: Array(index + 1).fill("key") })) });
    const path = "web/scripts/i18n-dynamic-keys.json";
    expect(await loosened(path, registry("a.ts"), { sites: [{ file: "a.ts", keys: ["key", "more"] }] })).toEqual([]);
    expect(await loosened(path, registry("a.ts"), registry("a.ts", "b.ts"))).toHaveLength(1);
  });

  it("rejects a suppression count that rises", async () => {
    const suppressions = (count: number) => ({ "src/a.ts": { "max-depth": { count } } });
    expect(await loosened("eslint-suppressions.json", suppressions(1), suppressions(2))).toEqual([
      "eslint-suppressions.json: src/a.ts, max-depth count raised from 1 to 2",
    ]);
  });

  it("rejects a known a11y violation in one more state", async () => {
    const source = (states: string) =>
      `export const knownViolations: unknown[] = [{ rule: "region", source: "menu", reason: "r", at: { desktop: [${states}] } }];`;
    const path = "e2e/a11y/known-violations.ts";
    expect(await loosened(path, source(`"a", "b"`), source(`"a"`))).toEqual([]);
    expect(await loosened(path, source(`"a"`), source(`"a", "b"`))).toHaveLength(1);
  });

  it("reads every ratchet file of the repository", async () => {
    for (const entry of RATCHETS.filter((each) => !each.optional)) {
      expect(await entry.read(readFileSync(new URL(`../${entry.path}`, import.meta.url), "utf8")), entry.path).not.toHaveLength(0);
    }
  });
});
