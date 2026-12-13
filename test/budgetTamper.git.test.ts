import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ratchet } from "../scripts/budget/ratchets.js";
import { checkBudgets } from "../scripts/budget/tamper.js";

const ratchet: Ratchet = {
  path: "budget.json",
  fileRoot: "",
  read: (text) => Object.entries(JSON.parse(text) as Record<string, number>).map(([file, value]) => ({ file, detail: "budget", value })),
};

const budget = (a: number) => JSON.stringify({ "a.ts": a, "c.ts": 260, "d.ts": 270, "e.ts": 280 }, null, 2);

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
const write = (file: string, content: string) => writeFileSync(join(root, file), content);
const check = (entry = ratchet) => checkBudgets(root, "HEAD", [entry]);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "budget-tamper-"));
  git("init", "-q");
  write("a.ts", "export const a = 1;\n".repeat(20));
  write("budget.json", budget(300));
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", "base");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("budgets against a base commit", () => {
  it("rejects an edit that raises a budget", async () => {
    expect(await check()).toEqual([]);
    write("budget.json", budget(301));
    expect(await check()).toEqual(["budget.json: a.ts, budget raised from 300 to 301"]);
  });

  it("accepts a budget moved along with its file", async () => {
    git("mv", "a.ts", "b.ts");
    write("budget.json", budget(300).replace("a.ts", "b.ts"));
    expect(await check()).toEqual([]);
  });

  it("fails when a ratchet file disappears", async () => {
    rmSync(join(root, "budget.json"));
    expect(await check()).toEqual(["budget.json: ratchet file is missing"]);
  });

  it("requires a ratchet file unless it is optional", async () => {
    const absent = { ...ratchet, path: "none.json" };
    expect(await check(absent)).toHaveLength(1);
    expect(await check({ ...absent, optional: true })).toEqual([]);
  });

  it("compares a moved ratchet file with its old path", async () => {
    git("mv", "budget.json", "moved.json");
    write("moved.json", budget(301));
    expect(await check({ ...ratchet, path: "moved.json" })).toEqual(["moved.json: a.ts, budget raised from 300 to 301"]);
  });

  it("passes a new ratchet file only when it is optional", async () => {
    write("new.json", budget(900));
    expect(await check({ ...ratchet, path: "new.json" })).toHaveLength(1);
    expect(await check({ ...ratchet, path: "new.json", optional: true })).toEqual([]);
  });
});
