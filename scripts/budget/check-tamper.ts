// Fails when a change loosens a ratchet file.
//   tsx scripts/budget/check-tamper.ts [base commit]   default: where the branch left origin/master
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBudgets } from "./tamper.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const base = process.argv[2] ?? execFileSync("git", ["merge-base", "origin/master", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const problems = await checkBudgets(root, base);

for (const problem of problems) console.error(`FAIL: ${problem}`);
if (problems.length) {
  console.error(
    [
      "  Fix the code, not the budget.",
      "  Loosening one is a maintainer's decision: the pull request gets the budget-change label and the reason in its body.",
      "  Agents must ask for it instead of setting it.",
    ].join("\n"),
  );
}
console.log(`check:budget-tamper: ${problems.length} problem(s) against ${base}`);
process.exit(problems.length ? 1 : 0);
