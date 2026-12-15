import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error untyped build script
import { checkAgentDocs } from "../scripts/check-agent-docs.mjs";

let root: string;

function put(path: string, content = "") {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/** The problems after writing `text` as the root AGENTS.md. */
function problemsOf(...text: string[]): string[] {
  put("AGENTS.md", text.join("\n"));
  return checkAgentDocs(root).problems;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agent-docs-"));
  put("package.json", JSON.stringify({ scripts: { test: "x", "check:names": "x" } }));
  put("web/package.json", JSON.stringify({ scripts: { "check:deps": "x" } }));
  put("docs/guide.md", "# Guide\n\n## Join\n\n## Join\n\n## The `src/` folder (and more)\n\n```\n# not a heading\n```\n");
  put("src/modules/join/index.ts");
  put("src/modules/voice/index.ts");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("checkAgentDocs", () => {
  it("accepts files, folders, braces, links and scripts that exist", () => {
    const problems = problemsOf(
      "`src/modules/{join,voice}/index.ts` `src/modules/join/` `index.ts`",
      "[the guide](docs/guide.md#join) [elsewhere](https://example.org/a.md)",
      "`npm test` `npm --prefix web run check:deps` `check:deps`",
      "```bash",
      "npm run check:names   # runs src/gone.ts, a comment",
      "```",
    );
    expect(problems).toEqual([]);
  });

  it("reports a file or folder that is gone, with its line", () => {
    expect(problemsOf("", "`src/modules/gone.ts` and `src/gone/`")).toEqual([
      'AGENTS.md:2: no such file "src/modules/gone.ts"',
      'AGENTS.md:2: no such file "src/gone/"',
    ]);
  });

  it("reports the one missing choice of a brace group", () => {
    expect(problemsOf("`src/modules/{join,admin}/index.ts`")).toEqual(['AGENTS.md:1: no such file "src/modules/admin/index.ts"']);
  });

  it("reports a script that neither package has", () => {
    expect(problemsOf("`npm run check:gone` `check:lost`", "```", "npm --prefix web run check:names", "```")).toEqual([
      'AGENTS.md:1: no such npm script "npm run check:gone"',
      'AGENTS.md:1: no such npm script "check:lost"',
      'AGENTS.md:3: no such npm script "npm --prefix web run check:names"',
    ]);
  });

  it("reports a broken link, resolved from the document's folder", () => {
    put("web/AGENTS.md", "[up](../docs/guide.md) [wrong](docs/guide.md)");
    expect(problemsOf("")).toEqual(['web/AGENTS.md:1: broken link "docs/guide.md"']);
  });

  it("reports a link to a heading that is gone, with the same anchors GitHub makes", () => {
    expect(
      problemsOf(
        "[a](docs/guide.md#join) [b](docs/guide.md#join-1) [c](docs/guide.md#the-src-folder-and-more) [d](#own-heading)",
        "[e](docs/guide.md#join-2) [f](docs/guide.md#not-a-heading) [g](#missing)",
        "## Own heading",
      ),
    ).toEqual([
      'AGENTS.md:2: broken link "docs/guide.md#join-2", no such heading in docs/guide.md',
      'AGENTS.md:2: broken link "docs/guide.md#not-a-heading", no such heading in docs/guide.md',
      'AGENTS.md:2: broken link "#missing", no such heading in AGENTS.md',
    ]);
  });

  it("reads only the links of README.md, CONTRIBUTING.md and docs/", () => {
    put("CONTRIBUTING.md", "`src/gone.ts` and `npm run check:gone` are examples. [guide](docs/guide.md#join) [gone](docs/gone.md)");
    put("docs/guide.md", "# Join\n[back](../CONTRIBUTING.md#nowhere)");
    expect(problemsOf("")).toEqual([
      'CONTRIBUTING.md:1: broken link "docs/gone.md"',
      'docs/guide.md:2: broken link "../CONTRIBUTING.md#nowhere", no such heading in CONTRIBUTING.md',
    ]);
  });

  it("reads a path relative to the document's folder first", () => {
    put("web/src/main.ts");
    put("web/AGENTS.md", "`src/main.ts`");
    expect(problemsOf("")).toEqual([]);
  });

  it("skips placeholders, kinds of file, aliases, routes and prose", () => {
    expect(problemsOf("`<name>.test.ts` `*.vue` `.vue` `@/gone.ts` `/api/admin` `code/params` src/gone.ts")).toEqual([]);
  });

  it("fails when the root AGENTS.md is missing", () => {
    expect(checkAgentDocs(root).problems).toEqual(["AGENTS.md: required document is missing"]);
  });
});
