// What differs from a commit in the working tree, staged and untracked files included. Deleted files are left out.
import { execFileSync } from "node:child_process";

const git = (root: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });

const names = (output: string): string[] => output.split("\0").filter(Boolean);

export function changedFiles(root: string, base: string): string[] {
  const tracked = names(git(root, "diff", "--name-only", "--diff-filter=d", "-z", base));
  const untracked = names(git(root, "ls-files", "--others", "--exclude-standard", "-z"));
  return [...new Set([...tracked, ...untracked])];
}

/** Where this branch left `ref`, or HEAD in a clone that does not have it. */
export function mergeBase(root: string, ref = "origin/master"): string {
  try {
    return git(root, "merge-base", "HEAD", ref).trim();
  } catch {
    return "HEAD";
  }
}
