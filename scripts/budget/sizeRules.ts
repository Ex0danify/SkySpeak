// Hard limits fail outright. Files over a soft limit are listed in the budget and may only shrink.
import { matchesGlob } from "node:path";
import type { FileShape } from "./codeLines.js";

export interface Category {
  name: string;
  match: string[];
  hard: number;
  soft?: number;
}

export interface SizePolicy {
  categories: Category[];
  budget: Record<string, number>;
}

export interface SizeResult {
  errors: string[];
  shrunk: string[];
  budget: Record<string, number>;
}

export interface SizeHint {
  overHard: boolean;
  message: string;
}

export const AREAS: Record<string, { roots: string[]; extensions: RegExp }> = {
  gateway: { roots: ["src", "test"], extensions: /\.ts$/ },
  web: { roots: ["web/src"], extensions: /\.(vue|ts)$/ },
};

/** Whether one of the areas counts this repository path. */
export function isSizeChecked(file: string): boolean {
  return Object.values(AREAS).some((area) => area.extensions.test(file) && area.roots.some((dir) => file.startsWith(`${dir}/`)));
}

const LISTED_FUNCTIONS = 3;

const ADVICE = [
  "  Extract one cohesive concern into a new file named after its main export (same folder, or a subfolder with an",
  "  index.ts barrel when 3+ files share a prefix).",
  "  Do not split by line count, do not rename to dodge the name check, do not raise the budget.",
].join("\n");

function categoryOf(policy: SizePolicy, file: string): Category {
  const category = policy.categories.find((entry) => entry.match.some((glob) => matchesGlob(file, glob)));
  if (!category) throw new Error(`no size category matches ${file}`);
  return category;
}

function failure(file: string, shape: FileShape, category: Category, listed: number | undefined): string {
  const soft = category.soft === undefined ? "" : `, soft ${category.soft}`;
  const budget = listed === undefined ? "" : `, budget ${listed}`;
  const longest = [...shape.functions]
    .sort((a, b) => b.lines - a.lines)
    .slice(0, LISTED_FUNCTIONS)
    .map((fn) => `${fn.name} (${fn.lines})`)
    .join(", ");
  return [
    `${file}: ${shape.codeLines} code lines (hard ${category.hard}${soft}${budget}).`,
    `  Longest functions: ${longest || "none"}. Imports: ${shape.imports}.`,
    ADVICE,
  ].join("\n");
}

/** The most code lines a file may have without a hint, whatever its budget says. */
export function softLimit(policy: SizePolicy, file: string): number {
  const category = categoryOf(policy, file);
  return category.soft ?? category.hard;
}

function ratchetState(codeLines: number, listed: number | undefined): string {
  if (listed === undefined) return "  The size gate fails: only files listed in the budget may be over the soft limit.";
  if (codeLines > listed) return `  The size gate fails until this file is back at its budget of ${listed}.`;
  return "  The size gate passes, but extract before you add more.";
}

/** What to tell whoever just edited this file, or nothing while it is within the soft limit. */
export function sizeHint(policy: SizePolicy, file: string, shape: FileShape): SizeHint | undefined {
  if (shape.codeLines <= softLimit(policy, file)) return undefined;
  const category = categoryOf(policy, file);
  const listed = policy.budget[file];
  const message = failure(file, shape, category, listed);
  if (shape.codeLines > category.hard) return { overHard: true, message };
  return { overHard: false, message: `${message}\n${ratchetState(shape.codeLines, listed)}` };
}

/** `budget` in the result only lowers or removes entries of the given one. */
export function evaluateSizes(policy: SizePolicy, shapes: ReadonlyMap<string, FileShape>): SizeResult {
  const errors: string[] = [];
  const shrunk: string[] = [];
  const budget: Record<string, number> = {};
  for (const [file, shape] of [...shapes].sort(([a], [b]) => a.localeCompare(b))) {
    const category = categoryOf(policy, file);
    const listed = policy.budget[file];
    const allowed = listed ?? category.soft ?? category.hard;
    if (shape.codeLines > Math.min(allowed, category.hard)) errors.push(failure(file, shape, category, listed));
    if (listed === undefined) continue;
    if (shape.codeLines < listed) shrunk.push(file);
    if (category.soft !== undefined && shape.codeLines > category.soft) {
      budget[file] = Math.min(shape.codeLines, listed);
    }
  }
  return { errors, shrunk, budget };
}
