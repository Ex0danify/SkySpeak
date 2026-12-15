// Fails when the change touches what the real-server suite covers and the last green run is not for this tree.
//   tsx scripts/realRun/check-real-run.ts [base commit]   default: where the branch left origin/master
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeBase } from "../changedFiles.js";
import { checkRealRun } from "./gate.js";

// CI sets this for the pull requests nobody can run Docker for: Dependabot, release-please and forks.
const SKIP_VARIABLE = "SKYSPEAK_SKIP_REAL_RUN_GATE";

if (process.env[SKIP_VARIABLE] === "1") {
  console.log(`check:real-run: skipped (${SKIP_VARIABLE}=1)`);
  process.exit(0);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const base = process.argv[2] ?? mergeBase(root);
const problems = checkRealRun(root, base);

for (const problem of problems) console.error(`FAIL: ${problem}`);
if (problems.length) {
  console.error(
    [
      "  Run the real-server suite on this tree, it writes the result file when everything passes:",
      "    SKYSPEAK_TEST_TS_LICENSE=accept npm run test:real",
      "  The person running it accepts the TeamSpeak server license (CONTRIBUTING.md), an agent never does.",
      "  Commit the new file with the change. Do not edit it by hand.",
    ].join("\n"),
  );
}
console.log(`check:real-run: ${problems.length} problem(s) against ${base.slice(0, 12)}`);
process.exit(problems.length ? 1 : 0);
