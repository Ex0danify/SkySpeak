// The quick gate for while you edit: size, names and layer rules on the whole tree, ESLint on the changed files.
// No type check and no tests.
//
//   npm run check:fast                 ESLint on what changed since origin/master, uncommitted work included
//   npm run check:fast -- <file>...    ESLint on these files
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { changedFiles, mergeBase } from "./changedFiles.js";

const GATEWAY_GATES = ["check:gateway-size", "check:gateway-names", "check:gateway-deps", "check:real-run"];
const WEB_GATES = ["check:file-size", "check:names", "check:deps"];
const LINTABLE = /\.(?:ts|vue|js|mjs|cjs)$/;

interface Result {
  name: string;
  ok: boolean;
  output: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function run(name: string, command: string, args: string[]): Promise<Result> {
  return new Promise((done) => {
    execFile(command, args, { cwd: root, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      done({ name, ok: !error, output: `${stdout}${stderr}`.trim() || (error?.message ?? "") });
    });
  });
}

// Started through npm, its own entry point works on every platform without a shell.
function npm(name: string, args: string[]): Promise<Result> {
  const cli = process.env.npm_execpath;
  return cli ? run(name, process.execPath, [cli, ...args]) : run(name, "npm", args);
}

const started = Date.now();
const requested = process.argv.slice(2);
const files = requested.length ? requested : changedFiles(root, mergeBase(root)).filter((file) => LINTABLE.test(file));

const steps = [
  ...GATEWAY_GATES.map((gate) => npm(gate, ["run", "--silent", gate])),
  ...WEB_GATES.map((gate) => npm(gate, ["--prefix", "web", "run", "--silent", gate])),
];
if (files.length) {
  const eslint = join(root, "node_modules", "eslint", "bin", "eslint.js");
  steps.push(run(`eslint (${files.length} file(s))`, process.execPath, [eslint, "--no-warn-ignored", "--", ...files]));
}

const results = await Promise.all(steps);
for (const { name, ok, output } of results) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  // ESLint prints only what it found, warnings included, so its output is shown even when it passes.
  if (output && (!ok || name.startsWith("eslint"))) console.log(output);
}
const failed = results.filter((result) => !result.ok).length;
console.log(`check:fast: ${results.length} check(s), ${failed} failed, ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exitCode = failed ? 1 : 0;
