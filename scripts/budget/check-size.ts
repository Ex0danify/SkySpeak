//   tsx scripts/budget/check-size.ts <gateway|web>             check one area
//   tsx scripts/budget/check-size.ts <gateway|web> --update    lower or remove budget entries, never add or raise
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { fileShape, type FileShape } from "./codeLines.js";
import { evaluateSizes, type SizePolicy } from "./sizeRules.js";

const AREAS: Record<string, { roots: string[]; extensions: RegExp }> = {
  gateway: { roots: ["src", "test"], extensions: /\.ts$/ },
  web: { roots: ["web/src"], extensions: /\.(vue|ts)$/ },
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const policyPath = join(root, "scripts", "budget", "size-policy.json");
const [areaName = "", flag] = process.argv.slice(2);
const area = AREAS[areaName];
if (!area) {
  console.error(`check:size: unknown area "${areaName}", expected ${Object.keys(AREAS).join(" or ")}`);
  process.exit(1);
}

const shapes = new Map<string, FileShape>();
function walk(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (area?.extensions.test(entry.name)) {
      const file = relative(root, full).split(sep).join("/");
      shapes.set(file, fileShape(file, readFileSync(full, "utf8")));
    }
  }
}
for (const dir of area.roots) walk(join(root, dir));

const policy = JSON.parse(readFileSync(policyPath, "utf8")) as SizePolicy;
const inArea = (file: string): boolean => area.roots.some((dir) => file.startsWith(`${dir}/`));
const entries = Object.entries(policy.budget);
const own = Object.fromEntries(entries.filter(([file]) => inArea(file)));
const result = evaluateSizes({ ...policy, budget: own }, shapes);
for (const file of Object.keys(own)) {
  if (!shapes.has(file)) result.errors.push(`${file}: in the budget but missing (rekey or remove it)`);
}

for (const error of result.errors) console.error(`FAIL: ${error}`);
if (result.errors.length === 0 && flag === "--update") {
  const others = entries.filter(([file]) => !inArea(file));
  const budget = Object.fromEntries([...others, ...Object.entries(result.budget)].sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(policyPath, `${JSON.stringify({ ...policy, budget }, null, 2)}\n`);
  console.log(`check:size ${areaName}: budget updated, ${Object.keys(result.budget).length} entry(ies)`);
} else if (result.errors.length === 0 && result.shrunk.length > 0) {
  console.log(`check:size ${areaName}: ${result.shrunk.length} file(s) shrank, run with --update to lower the budget`);
}
console.log(`check:size ${areaName}: ${result.errors.length} problem(s)`);
process.exit(result.errors.length ? 1 : 0);
