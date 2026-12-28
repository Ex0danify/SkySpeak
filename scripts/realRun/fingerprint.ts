import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

/** Written by `npm run test:real` after a full green run, never by hand. */
export const RESULT_FILE = "e2e/real/last-run.json";

// What the real-server suite can notice: the gateway, the web app, the suite itself and the dependencies.
export const DIRECTORIES = ["src", "web/src", "e2e/real", "e2e/support"];
const FILES = ["package.json", "package-lock.json", "web/package.json"];

// Unit tests, their support code, docs and local leftovers (the identities of the suite) change nothing a real run sees.
const IGNORED_NAME = /^\.|^(testSupport|testSetup\.ts)$|\.test\.ts$|\.md$/;
// The test harness of a lib in src/lib. A recorded run never loads it.
const LIB_TEST_HARNESS = /^src\/lib\/[^/]+\/testing\//;

/** Whether a change to this repository-relative path asks for a new real run. */
export function isFingerprinted(path: string): boolean {
  if (path === RESULT_FILE || LIB_TEST_HARNESS.test(path)) return false;
  if (path.split("/").some((part) => IGNORED_NAME.test(part))) return false;
  return FILES.includes(path) || DIRECTORIES.some((directory) => path.startsWith(`${directory}/`));
}

function* walk(root: string, path: string): Generator<string> {
  const absolute = join(root, path);
  if (!statSync(absolute).isDirectory()) {
    yield path;
    return;
  }
  for (const entry of readdirSync(absolute).sort()) {
    if (!IGNORED_NAME.test(entry)) yield* walk(root, posix.join(path, entry));
  }
}

/** Hash of every input of the real run, read from disk and independent of git. */
export function realRunFingerprint(root: string): string {
  const hash = createHash("sha256");
  for (const input of [...DIRECTORIES, ...FILES]) {
    // A skipped input would shrink what the recorded run covers without a word.
    if (!existsSync(join(root, input)))
      throw new Error(`${input} is an input of the real run and is missing, update scripts/realRun/fingerprint.ts`);
    for (const path of walk(root, input)) {
      if (!isFingerprinted(path)) continue;
      hash.update(path);
      hash.update("\0");
      hash.update(readFileSync(join(root, path)));
      hash.update("\0");
    }
  }
  return hash.digest("hex");
}
