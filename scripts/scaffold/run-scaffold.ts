// Makes a new folder that the gates accept right away.
//
//   npm run new:module -- <name> --after <module>
//   npm run new:feature -- <name> --layer feature|base
//   npm run new:folder -- <path> [--layer <admin layer>]
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { scaffold, type ScaffoldRequest } from "./scaffold.js";

const USAGE = {
  module: "npm run new:module -- <name> --after <module>",
  feature: "npm run new:feature -- <name> --layer feature|base",
  folder: "npm run new:folder -- <path> [--layer <admin layer>]",
};

function toRequest(args: string[]): ScaffoldRequest {
  const options = { after: { type: "string" }, layer: { type: "string" } } as const;
  const { positionals, values } = parseArgs({ args, options, allowPositionals: true });
  const [kind, target, extra] = positionals;
  if (target && !extra) {
    if (kind === "module" && !values.layer) return { kind, name: target, after: values.after ?? "" };
    if (kind === "feature" && !values.after) return { kind, name: target, layer: values.layer ?? "" };
    if (kind === "folder" && !values.after) return { kind, path: target, layer: values.layer };
  }
  const usage = kind && kind in USAGE ? [USAGE[kind as keyof typeof USAGE]] : Object.values(USAGE);
  throw new Error(`usage: ${usage.join("\n       ")}`);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

try {
  const { created, list } = await scaffold(root, toRequest(process.argv.slice(2)));
  for (const file of created) console.log(`created ${file}`);
  if (list) console.log(`listed in scripts/architecture.json under "${list}"`);
  if (!created.length && !list) console.log("nothing to do, the folder is complete");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
