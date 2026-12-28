// Naming check for src/, test/ and e2e/. Twin of web/scripts/check-names.mjs.
//
//   npm run check:gateway-names
//
// Rules: files and folders are camelCase, no utils, helpers, common or misc basenames, tests are
// name.aspect.test.ts with every part before .test.ts camelCase. The basename is the part before the first dot.
// AGENTS.md and README.md are exempt, coding agents, npm and GitHub look for those exact names.
// SEVERITY error fails the run, warn only lists offenders.
import { readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { BANNED_NAMES, CAMEL_NAME } from "./nameRules.mjs";

const SEVERITY = "error";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIXED_NAMES = new Set(["AGENTS.md", "README.md"]);

const offenders = [];

function check(relPath, name, isDir) {
  if (FIXED_NAMES.has(name)) return;
  const parts = isDir ? [name] : name.replace(/\.test\.[cm]?[jt]s$/, "").split(".");
  const isTest = !isDir && /\.test\.[cm]?[jt]s$/.test(name);
  // Plain files are checked by basename only (`a.b.ts` -> `a`); tests also check each aspect.
  const checked = isDir ? parts : isTest ? parts : [parts[0]];
  const problems = [];
  for (const part of checked) if (!CAMEL_NAME.test(part)) problems.push(`"${part}" is not camelCase`);
  if (BANNED_NAMES.has(parts[0].toLowerCase())) problems.push(`banned name "${parts[0]}"`);
  if (problems.length) offenders.push(`${relPath}${isDir ? "/" : ""}: ${problems.join(", ")}`);
}

// `only` limits which files are named-checked. e2e/ holds generated and data files (last-run.json, compose.yml, screenshots)
// that nobody names by hand, so only its TypeScript files and folders count.
function walk(dir, only = /./) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    const rel = relative(root, full).split(sep).join("/");
    if (entry.isDirectory()) {
      check(rel, entry.name, true);
      walk(full, only);
    } else if (only.test(entry.name)) {
      check(rel, entry.name, false);
    }
  }
}

walk(join(root, "src"));
walk(join(root, "test"));
walk(join(root, "e2e"), /\.ts$/);

const label = SEVERITY === "error" ? "FAIL" : "WARN";
for (const line of offenders) console.error(`${label}: ${line}`);
console.log(`check:gateway-names: ${offenders.length} offender(s) (${SEVERITY})`);
process.exit(offenders.length && SEVERITY === "error" ? 1 : 0);
