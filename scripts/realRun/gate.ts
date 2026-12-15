import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RESULT_FILE, isFingerprinted, realRunFingerprint } from "./fingerprint.js";

/** What a full green `npm run test:real` leaves behind. */
export interface RealRunResult {
  fingerprint: string;
  /** The server image the run used, by digest when Docker knows one. */
  image: string;
  passed: number;
  skipped: number;
  finishedAt: string;
}

const git = (root: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });

/** Everything that differs from `base` in the working tree, deleted and untracked files included. */
function changedSince(root: string, base: string): string[] {
  const tracked = git(root, "diff", "--name-only", "-z", base).split("\0");
  const untracked = git(root, "ls-files", "--others", "--exclude-standard", "-z").split("\0");
  return [...new Set([...tracked, ...untracked])].filter(Boolean);
}

/** CI fails on a stale result, a developer's machine only warns, so a change can be worked on without a real run each time. */
export const failsOnProblems = (env: NodeJS.ProcessEnv = process.env): boolean => env.CI === "true" || env.CI === "1";

const short = (hash: string): string => hash.slice(0, 12);

/**
 * A change to what the real run sees needs a result file that matches the tree. A change to anything else does not, so a
 * stale file on `master` (a dependency bump, say) blocks only the pull requests that touch those paths themselves.
 * Returns the problems, none when the gate passes.
 */
export function checkRealRun(root: string, base: string): string[] {
  const touched = changedSince(root, base).filter(isFingerprinted);
  if (!touched.length) return [];

  const file = join(root, RESULT_FILE);
  if (!existsSync(file))
    return [`${RESULT_FILE} is missing, and ${touched.length} changed file(s) are covered by the real run (${touched[0]}, ...)`];
  const recorded = (JSON.parse(readFileSync(file, "utf8")) as Partial<RealRunResult>).fingerprint;
  const actual = realRunFingerprint(root);
  if (recorded === actual) return [];
  return [
    `${RESULT_FILE} is for ${recorded ? short(recorded) : "no fingerprint"}, this tree is ${short(actual)}, and ${touched.length} changed file(s) are covered by the real run (${touched[0]}, ...)`,
  ];
}
