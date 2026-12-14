// After-edit hook for coding agents: says when an edited file is over its soft size limit.
//
//   tsx scripts/budget/edit-hook.ts <file>...   report these files
//   tsx scripts/budget/edit-hook.ts             Claude Code PostToolUse hook, reads the tool call from stdin
//
// Silent within the soft limit. Exits 2 only for a file over the hard limit.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { changedFiles } from "../changedFiles.js";
import { isSizeChecked, sizeHint, softLimit, type SizeHint, type SizePolicy } from "./sizeRules.js";

// Editing tools of MCP servers name no file in a common way, so their edits are found by modification time.
const RECENT_MS = 30_000;

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const policy = JSON.parse(readFileSync(join(root, "scripts", "budget", "size-policy.json"), "utf8")) as SizePolicy;

function recentlyChanged(): string[] {
  const since = Date.now() - RECENT_MS;
  return changedFiles(root, "HEAD").filter((file) => statSync(join(root, file)).mtimeMs > since);
}

function filesOfToolCall(): string[] {
  const call = JSON.parse(readFileSync(0, "utf8")) as { tool_input?: { file_path?: string } };
  const file = call.tool_input?.file_path;
  return file ? [file] : recentlyChanged();
}

async function hintFor(file: string): Promise<SizeHint | undefined> {
  const full = resolve(root, file);
  const path = relative(root, full).split(sep).join("/");
  if (!isSizeChecked(path) || !existsSync(full)) return undefined;
  const text = readFileSync(full, "utf8");
  // A file never has more code lines than lines, so most edits do not load the TypeScript parser.
  if (text.split("\n").length <= softLimit(policy, path)) return undefined;
  const { fileShape } = await import("./codeLines.js");
  return sizeHint(policy, path, fileShape(path, text));
}

const requested = process.argv.slice(2);
const files = requested.length ? requested : filesOfToolCall();
const hints = (await Promise.all(files.map(hintFor))).filter((hint) => hint !== undefined);

if (hints.length) {
  const message = hints.map((hint) => hint.message).join("\n\n");
  if (hints.some((hint) => hint.overHard)) {
    process.stderr.write(`${message}\n`);
    process.exitCode = 2;
  } else if (requested.length) {
    console.log(message);
  } else {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } }));
  }
}
