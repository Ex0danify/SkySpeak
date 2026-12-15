import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DIRECTORIES } from "./fingerprint.js";

const prettier = fileURLToPath(new URL("../../node_modules/prettier/bin/prettier.cjs", import.meta.url));

/**
 * The files Prettier would change in the directories a real run covers. A run is only recorded when this is empty, so the
 * format job in CI never has a covered file left to fix, which would invalidate the recorded fingerprint.
 */
export function unformattedFiles(root: string, directories: string[] = DIRECTORIES): string[] {
  const args = [prettier, "--list-different", "--ignore-unknown", "--no-error-on-unmatched-pattern", ...directories];
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
  // Exit code 1 means files differ, anything else but 0 means Prettier itself failed.
  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw new Error(`Prettier could not check ${directories.join(", ")}: ${result.error?.message ?? result.stderr}`);
  }
  return result.stdout.split("\n").filter(Boolean);
}
