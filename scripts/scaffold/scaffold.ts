// Creates a module, a feature or a sub-folder and gives it its place in scripts/architecture.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { format, resolveConfig } from "prettier";
import { BANNED_NAMES, CAMEL_NAME } from "../nameRules.mjs";

export type ScaffoldRequest =
  | { kind: "module"; name: string; after: string }
  | { kind: "feature"; name: string; layer: string }
  | { kind: "folder"; path: string; layer?: string };

export interface ScaffoldResult {
  created: string[];
  /** The list the folder was added to, when it needs a place in one. */
  list?: string;
}

interface Architecture {
  gateway: { modules: string[] };
  web: {
    features: Record<string, string[]>;
    admin: { layers: { name: string; folders: string[] }[]; unlayered: string[] };
  };
}

interface Plan {
  dir: string;
  barrel: boolean;
  list?: string;
}

const DATA_FILE = "scripts/architecture.json";
const FEATURES_DIR = "web/src/features";
const ADMIN_DIR = `${FEATURES_DIR}/admin`;
// room/ is one folder of its own, so no feature is added to its layer.
const FEATURE_LAYERS = ["feature", "base"];
const SUB_FOLDER = /^(?:src\/modules|web\/src\/features)\/[^/]+\/.+$/;

function assertName(name: string): void {
  if (!CAMEL_NAME.test(name)) throw new Error(`"${name}" is not camelCase`);
  if (BANNED_NAMES.has(name.toLowerCase())) throw new Error(`"${name}" is a banned name, name the folder after what it holds`);
}

function assertUnlisted(listed: string[], name: string, list: string): void {
  if (listed.includes(name)) throw new Error(`"${name}" is already under "${list}" in ${DATA_FILE}`);
}

function oneOf(value: string | undefined, choices: string[], flag: string): string {
  if (value && choices.includes(value)) return value;
  throw new Error(`--${flag} must be one of ${choices.join(", ")}`);
}

function planModule(data: Architecture, name: string, after: string): Plan {
  const list = "gateway.modules";
  const { modules } = data.gateway;
  assertName(name);
  assertUnlisted(modules, name, list);
  modules.splice(modules.indexOf(oneOf(after, modules, "after")) + 1, 0, name);
  return { dir: `src/modules/${name}`, barrel: true, list };
}

function planFeature(data: Architecture, name: string, layer: string): Plan {
  const list = "web.features";
  const { features } = data.web;
  assertName(name);
  assertUnlisted(Object.values(features).flat(), name, list);
  features[oneOf(layer, FEATURE_LAYERS, "layer")].push(name);
  return { dir: `${FEATURES_DIR}/${name}`, barrel: true, list };
}

function planAdminFolder(data: Architecture, name: string, layer: string | undefined): Plan {
  const list = "web.admin";
  const { layers, unlayered } = data.web.admin;
  assertUnlisted([...layers.flatMap((entry) => entry.folders), ...unlayered], name, list);
  const chosen = oneOf(
    layer,
    layers.map((entry) => entry.name),
    "layer",
  );
  layers.find((entry) => entry.name === chosen)?.folders.push(name);
  return { dir: `${ADMIN_DIR}/${name}`, barrel: false, list };
}

function planFolder(root: string, data: Architecture, path: string, layer: string | undefined): Plan {
  const dir = posix.normalize(path).replace(/\/$/, "");
  if (!SUB_FOLDER.test(dir)) throw new Error("new:folder makes a sub-folder of a module or feature, such as src/modules/voice/<name>");
  const name = posix.basename(dir);
  const parent = posix.dirname(dir);
  assertName(name);
  if (!existsSync(join(root, parent))) throw new Error(`${parent}/ does not exist`);
  if (parent === ADMIN_DIR) return planAdminFolder(data, name, layer);
  if (layer) throw new Error(`--layer applies only to a folder directly in ${ADMIN_DIR}/`);
  // A sub-folder has no barrel of its own, the module or feature around it has one.
  return { dir, barrel: false };
}

function makePlan(root: string, data: Architecture, request: ScaffoldRequest): Plan {
  if (request.kind === "module") return planModule(data, request.name, request.after);
  if (request.kind === "feature") return planFeature(data, request.name, request.layer);
  return planFolder(root, data, request.path, request.layer);
}

const testStub = (name: string): string =>
  `import { describe, it } from "vitest";\n\ndescribe("${name}", () => {\n  it.todo("has a first test");\n});\n`;

/** Writes what the folder lacks and never touches a file that is there. */
function fillFolder(root: string, { dir, barrel }: Plan): string[] {
  mkdirSync(join(root, dir), { recursive: true });
  const present = readdirSync(join(root, dir));
  const name = posix.basename(dir);
  const missing: [string, string][] = [];
  if (barrel && !present.includes("index.ts")) missing.push(["index.ts", "export {};\n"]);
  if (!present.some((file) => file.endsWith(".test.ts"))) missing.push([`${name}.test.ts`, testStub(name)]);
  for (const [file, content] of missing) writeFileSync(join(root, dir, file), content, { flag: "wx" });
  return missing.map(([file]) => `${dir}/${file}`);
}

export async function scaffold(root: string, request: ScaffoldRequest): Promise<ScaffoldResult> {
  const dataFile = join(root, DATA_FILE);
  const data = JSON.parse(readFileSync(dataFile, "utf8")) as Architecture;
  // Every check runs here, so a refused request writes nothing.
  const plan = makePlan(root, data, request);
  const created = fillFolder(root, plan);
  if (plan.list) {
    const options = { ...(await resolveConfig(dataFile)), filepath: dataFile };
    writeFileSync(dataFile, await format(JSON.stringify(data, null, 2), options));
  }
  return { created, list: plan.list };
}
