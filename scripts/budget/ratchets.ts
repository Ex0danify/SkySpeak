// Every ratchet file flattened to limits where a higher or a new one is looser.
import ts from "typescript";
import type { KnownViolation } from "../../e2e/a11y/known-violations.js";
import type { SizePolicy } from "./sizeRules.js";

export interface Limit {
  /** Path the entry is about, relative to the ratchet's `fileRoot`. Empty for global limits. */
  file: string;
  detail: string;
  value: number;
}

export interface Ratchet {
  path: string;
  fileRoot: string;
  optional?: boolean;
  read: (text: string) => Limit[] | Promise<Limit[]>;
}

type Counts = number | { [name: string]: Counts };

function leaves(file: string, detail: string, counts: Counts): Limit[] {
  if (typeof counts === "number") return [{ file, detail: detail || "count", value: counts }];
  return Object.entries(counts).flatMap(([name, inner]) => leaves(file, detail ? `${detail} ${name}` : name, inner));
}

function perFile(files: Record<string, Counts>): Limit[] {
  return Object.entries(files).flatMap(([file, counts]) => leaves(file, "", counts));
}

const allowed = (file: string, detail: string): Limit => ({ file, detail, value: 1 });

function sizePolicy(text: string): Limit[] {
  const { categories, budget } = JSON.parse(text) as SizePolicy;
  return [
    ...categories.flatMap(({ name, match, hard, soft }) => [
      { file: "", detail: `hard limit of ${name}`, value: hard },
      // Without a soft limit the hard one applies, so dropping it counts as raising it.
      { file: "", detail: `soft limit of ${name}`, value: soft ?? hard },
      ...match.map((glob) => allowed("", `glob ${glob} in ${name}`)),
    ]),
    ...Object.entries(budget).map(([file, value]) => ({ file, detail: "size budget", value })),
  ];
}

interface Budget {
  files: Record<string, Counts>;
  ignore?: { file: string }[];
}

function counted(text: string): Limit[] {
  const { files, ignore = [] } = JSON.parse(text) as Budget;
  return [...perFile(files), ...ignore.map((entry) => allowed(entry.file, "ignore entry"))];
}

function rawControls(text: string): Limit[] {
  const { entries } = JSON.parse(text) as { entries: { file: string; pattern: string; max: number }[] };
  return entries.map(({ file, pattern, max }) => ({ file, detail: `raw ${pattern}`, value: max }));
}

// Only the file list is a ratchet. New keys at a listed call site are ordinary work.
function dynamicKeys(text: string): Limit[] {
  const { sites } = JSON.parse(text) as { sites: { file: string }[] };
  return sites.map((site) => allowed(site.file, "dynamic key site"));
}

async function knownViolations(text: string): Promise<Limit[]> {
  const { outputText } = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.ESNext } });
  const module = (await import(`data:text/javascript,${encodeURIComponent(outputText)}`)) as { knownViolations: KnownViolation[] };
  return module.knownViolations.flatMap(({ rule, source, at }) =>
    Object.entries(at).flatMap(([project, states]) => states.map((state) => allowed("", `${rule} from ${source} at ${project} ${state}`))),
  );
}

export const RATCHETS: Ratchet[] = [
  { path: "scripts/budget/size-policy.json", fileRoot: "", read: sizePolicy },
  { path: "scripts/gateway-literals-budget.json", fileRoot: "", read: counted },
  { path: "web/scripts/token-budget.json", fileRoot: "web/", read: counted },
  { path: "web/scripts/i18n-literals-budget.json", fileRoot: "web/", read: counted },
  { path: "web/scripts/raw-controls-budget.json", fileRoot: "web/", read: rawControls },
  { path: "web/scripts/i18n-dynamic-keys.json", fileRoot: "web/src/", read: dynamicKeys },
  { path: "e2e/a11y/known-violations.ts", fileRoot: "", read: knownViolations },
  { path: "eslint-suppressions.json", fileRoot: "", optional: true, read: (text) => perFile(JSON.parse(text) as Record<string, Counts>) },
];
