import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changedFiles, mergeBase } from "../scripts/changedFiles.js";

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trim();
const write = (file: string, content: string) => writeFileSync(join(root, file), content);
const commit = (message: string) => {
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", message);
  return git("rev-parse", "HEAD");
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "changed-files-"));
  git("init", "-q");
  write(".gitignore", "ignored.ts\n");
  write("edited.ts", "export const a = 1;\n");
  write("removed.ts", "export const b = 1;\n");
  write("untouched.ts", "export const c = 1;\n");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("changed files", () => {
  it("lists committed, staged, unstaged and untracked work, without deleted or ignored files", () => {
    const base = commit("base");
    write("committed.ts", "1\n");
    commit("second");
    write("staged.ts", "1\n");
    git("add", "staged.ts");
    write("edited.ts", "export const a = 2;\n");
    write("new file.ts", "1\n");
    write("ignored.ts", "1\n");
    rmSync(join(root, "removed.ts"));

    expect(changedFiles(root, base).sort()).toEqual(["committed.ts", "edited.ts", "new file.ts", "staged.ts"]);
  });

  it("measures from where the branch left the other one", () => {
    const base = commit("base");
    git("branch", "upstream");
    write("edited.ts", "export const a = 2;\n");
    commit("on this branch");

    expect(mergeBase(root, "upstream")).toBe(base);
    expect(mergeBase(root, "origin/master")).toBe("HEAD");
  });
});
