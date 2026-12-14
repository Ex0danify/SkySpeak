// Fails when an AGENTS.md names a file or an npm script that does not exist.
//
//   npm run check:agent-docs
//
// Only code spans, fenced blocks and links are read. A path is a word with a known extension, a trailing slash or a
// first part such as src/. {a,b} is expanded, and a word holding <, > or * is a placeholder.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DOC = "AGENTS.md";
const SKIPPED_DIRS = new Set(["node_modules", "dist", "data", "test-results"]);
const EXTENSION = /\.(?:ts|vue|mjs|cjs|js|json|md|yml|yaml|css|sh|c|wasm|example)$/;
const TOP_LEVEL = /^(?:src|web|test|e2e|scripts|docs|\.github)\//;
const NPM_CALL = /\bnpm\s+(?:--prefix[\s=](\S+)\s+)?(?:run\s+([\w:.-]+)|(test|start)\b)/g;
const BARE_SCRIPT = /^(?:audit|build|check|compile|dev|format|i18n|lint|new|test):[\w:-]+$/;
const LINK_TARGET = /\]\(([^)\s]+)\)/g;
const SPAN = /`([^`]+)`/g;

/** Every file name in the tree and the path of every AGENTS.md. */
function scanTree(root, dir, found) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      const skipped = SKIPPED_DIRS.has(entry.name) || (entry.name.startsWith(".") && entry.name !== ".github");
      if (!skipped) scanTree(root, path, found);
    } else {
      found.names.add(entry.name);
      if (entry.name === ROOT_DOC) found.agentDocs.push(path);
    }
  }
  return found;
}

function expandBraces(word) {
  const group = /\{([^{}]+)\}/.exec(word);
  if (!group) return [word];
  const [before, after] = [word.slice(0, group.index), word.slice(group.index + group[0].length)];
  return group[1].split(",").flatMap((choice) => expandBraces(`${before}${choice}${after}`));
}

function isPath(word) {
  if (/[<>*$=]/.test(word) || /^(?:[@/~-]|[a-z]+:)/.test(word)) return false;
  if (word.endsWith("/") || TOP_LEVEL.test(word)) return true;
  // A lone `.vue` names a kind of file, not a file.
  return EXTENSION.test(word) && !/(?:^|\/)\.[^./]+$/.test(word);
}

function scriptsOf(root, packageDir) {
  const file = join(root, packageDir, "package.json");
  return existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, "utf8")).scripts ?? {}) : [];
}

function missingScripts(root, code) {
  const missing = [];
  for (const [call, prefix = ".", run, shorthand] of code.matchAll(NPM_CALL)) {
    if (!scriptsOf(root, prefix).includes(run ?? shorthand)) missing.push(`no such npm script "${call}"`);
  }
  if (BARE_SCRIPT.test(code) && ![".", "web"].some((dir) => scriptsOf(root, dir).includes(code))) {
    missing.push(`no such npm script "${code}"`);
  }
  return missing;
}

function missingPaths(root, docDir, code, names) {
  return code
    .split(/[\s()"']+/)
    .map((word) => word.replace(/[,;:.]$/, ""))
    .flatMap(expandBraces)
    .filter(isPath)
    .filter((path) => {
      if (existsSync(join(root, docDir, path)) || existsSync(join(root, path))) return false;
      return path.includes("/") || !names.has(path);
    })
    .map((path) => `no such file "${path}"`);
}

function brokenLinks(root, docDir, line) {
  return [...line.matchAll(LINK_TARGET)]
    .map(([, target]) => target.split("#")[0])
    .filter((target) => target && !/^[a-z]+:/.test(target) && !existsSync(join(root, docDir, target)))
    .map((target) => `broken link "${target}"`);
}

function checkDocument(root, doc, names) {
  const docDir = dirname(doc);
  let fenced = false;
  return readFileSync(join(root, doc), "utf8")
    .split("\n")
    .flatMap((line, index) => {
      if (line.trimStart().startsWith("```")) {
        fenced = !fenced;
        return [];
      }
      const snippets = fenced ? [line.split(" #")[0].trim()] : [...line.matchAll(SPAN)].map(([, code]) => code);
      const found = snippets.flatMap((code) => [...missingScripts(root, code), ...missingPaths(root, docDir, code, names)]);
      if (!fenced) found.push(...brokenLinks(root, docDir, line));
      return found.map((problem) => `${doc}:${index + 1}: ${problem}`);
    });
}

export function checkAgentDocs(root) {
  const { names, agentDocs } = scanTree(root, "", { names: new Set(), agentDocs: [] });
  const documents = [...new Set([ROOT_DOC, ...agentDocs])];
  const problems = documents.flatMap((doc) =>
    existsSync(join(root, doc)) ? checkDocument(root, doc, names) : [`${doc}: required document is missing`],
  );
  return { documents: documents.length, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { documents, problems } = checkAgentDocs(join(dirname(fileURLToPath(import.meta.url)), ".."));
  for (const problem of problems) console.error(`FAIL: ${problem}`);
  if (problems.length) console.error("Update the document to match the code.");
  console.log(`check:agent-docs: ${documents} document(s), ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
}
