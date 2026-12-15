// Fails when an AGENTS.md names a file or an npm script that does not exist, or when a link in any of the project's
// documents points at a file or a heading that is gone.
//
//   npm run check:agent-docs
//
// Only code spans, fenced blocks and links are read. A path is a word with a known extension, a trailing slash or a
// first part such as src/. {a,b} is expanded, and a word holding <, > or * is a placeholder. The other documents
// (README.md, CONTRIBUTING.md and docs/) hold many examples, so only their links are read.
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

const LINK_ONLY_DOCS = /^(?:README\.md|CONTRIBUTING\.md|docs\/.+\.md)$/;

/** Every file name in the tree, the path of every AGENTS.md and the documents whose links are read. */
function scanTree(root, dir, found) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      const skipped = SKIPPED_DIRS.has(entry.name) || (entry.name.startsWith(".") && entry.name !== ".github");
      if (!skipped) scanTree(root, path, found);
    } else {
      found.names.add(entry.name);
      if (entry.name === ROOT_DOC) found.agentDocs.push(path);
      if (LINK_ONLY_DOCS.test(path)) found.linkDocs.push(path);
    }
  }
  return found;
}

/** The anchors GitHub gives the headings of a markdown file, with -1, -2 for repeated ones. */
function headingAnchors(root, file) {
  const seen = new Map();
  let fenced = false;
  const anchors = new Set();
  for (const line of readFileSync(join(root, file), "utf8").split("\n")) {
    if (line.trimStart().startsWith("```")) fenced = !fenced;
    const heading = fenced ? null : /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (!heading) continue;
    const base = heading[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s/g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count ? `${base}-${count}` : base);
  }
  return anchors;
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

/** Problems of the links on one line of `doc`. A link to a heading must find that heading in the markdown file it names. */
function brokenLinks(root, doc, line, anchors) {
  const docDir = dirname(doc);
  return [...line.matchAll(LINK_TARGET)].flatMap(([, link]) => {
    const [target, anchor] = link.split("#");
    if (/^[a-z]+:/.test(link)) return [];
    const file = target ? posix.join(docDir, target) : doc;
    if (!existsSync(join(root, file))) return target ? [`broken link "${target}"`] : [];
    if (!anchor || !file.endsWith(".md")) return [];
    if (!anchors.has(file)) anchors.set(file, headingAnchors(root, file));
    return anchors.get(file).has(anchor) ? [] : [`broken link "${link}", no such heading in ${file}`];
  });
}

/** The problems of a document. With `linksOnly` it reads the links and nothing else. */
function checkDocument(root, doc, names, anchors, linksOnly) {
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
      const found = linksOnly
        ? []
        : snippets.flatMap((code) => [...missingScripts(root, code), ...missingPaths(root, docDir, code, names)]);
      if (!fenced) found.push(...brokenLinks(root, doc, line, anchors));
      return found.map((problem) => `${doc}:${index + 1}: ${problem}`);
    });
}

export function checkAgentDocs(root) {
  const { names, agentDocs, linkDocs } = scanTree(root, "", { names: new Set(), agentDocs: [], linkDocs: [] });
  const documents = [...new Set([ROOT_DOC, ...agentDocs])];
  const anchors = new Map();
  const problems = documents.flatMap((doc) =>
    existsSync(join(root, doc)) ? checkDocument(root, doc, names, anchors, false) : [`${doc}: required document is missing`],
  );
  const others = linkDocs.filter((doc) => !documents.includes(doc));
  problems.push(...others.flatMap((doc) => checkDocument(root, doc, names, anchors, true)));
  return { documents: documents.length + others.length, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { documents, problems } = checkAgentDocs(join(dirname(fileURLToPath(import.meta.url)), ".."));
  for (const problem of problems) console.error(`FAIL: ${problem}`);
  if (problems.length) console.error("Update the document to match the code.");
  console.log(`check:agent-docs: ${documents} document(s), ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
}
