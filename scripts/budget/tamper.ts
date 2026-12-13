import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RATCHETS, type Limit, type Ratchet } from "./ratchets.js";

const keyOf = (file: string, detail: string): string => `${file}\u0000${detail}`;

/** Moves the base entry of a renamed file to its new path, so a pure move needs no approval. */
function follow({ fileRoot }: Ratchet, limit: Limit, renames: ReadonlyMap<string, string>): Limit {
  const moved = limit.file ? renames.get(fileRoot + limit.file) : undefined;
  return moved?.startsWith(fileRoot) ? { ...limit, file: moved.slice(fileRoot.length) } : limit;
}

export function findLoosened(ratchet: Ratchet, base: Limit[], head: Limit[], renames: ReadonlyMap<string, string>): string[] {
  const before = new Map<string, number>();
  for (const limit of base.map((entry) => follow(ratchet, entry, renames))) before.set(keyOf(limit.file, limit.detail), limit.value);
  return head.flatMap(({ file, detail, value }) => {
    const old = before.get(keyOf(file, detail));
    if (old !== undefined && value <= old) return [];
    const change = old === undefined ? `added (${value})` : `raised from ${old} to ${value}`;
    const subject = file ? `${file}, ${detail}` : detail;
    return [`${ratchet.path}: ${subject} ${change}`];
  });
}

/** Compares the working tree under `root` with the commit `base`. */
export async function checkBudgets(root: string, base: string, ratchets: Ratchet[] = RATCHETS): Promise<string[]> {
  const git = (...args: string[]): string => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const atBase = new Set(git("ls-tree", "-r", "--name-only", "-z", base).split("\0"));
  // -z output is "R<score>", old path, new path for every rename.
  const fields = git("diff", "--name-status", "-z", "--find-renames", "--diff-filter=R", base).split("\0");
  const renames = new Map<string, string>();
  for (let i = 0; i + 2 < fields.length; i += 3) renames.set(fields[i + 1] ?? "", fields[i + 2] ?? "");
  const renamedFrom = new Map([...renames].map(([from, to]) => [to, from]));

  const problems: string[] = [];
  for (const ratchet of ratchets) {
    const basePath = renamedFrom.get(ratchet.path) ?? ratchet.path;
    const inBase = atBase.has(basePath);
    if (!existsSync(join(root, ratchet.path))) {
      if (inBase || !ratchet.optional) problems.push(`${ratchet.path}: ratchet file is missing`);
      continue;
    }
    if (!inBase) {
      // Otherwise moving a ratchet and rewriting it would look like a new one.
      if (!ratchet.optional) problems.push(`${ratchet.path}: not on the base, so there is nothing to compare it with`);
      continue;
    }
    const before = await ratchet.read(git("show", `${base}:${basePath}`));
    const after = await ratchet.read(readFileSync(join(root, ratchet.path), "utf8"));
    problems.push(...findLoosened(ratchet, before, after, renames));
  }
  return problems;
}
