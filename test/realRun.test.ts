import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isPlainRun } from "../e2e/real/lastRunReporter";
import { RESULT_FILE, isFingerprinted, realRunFingerprint } from "../scripts/realRun/fingerprint";
import { unformattedFiles } from "../scripts/realRun/formatted";
import { checkRealRun, failsOnProblems } from "../scripts/realRun/gate";

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
function put(path: string, content: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}
const commit = (message: string) => {
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", message);
};
/** What the reporter does after a full green run. */
const record = () => put(RESULT_FILE, JSON.stringify({ fingerprint: realRunFingerprint(root) }));

function seed() {
  root = mkdtempSync(join(tmpdir(), "real-run-"));
  put("src/index.ts", "export const a = 1;\n");
  put("web/src/main.ts", "export const b = 1;\n");
  put("e2e/real/chat.spec.ts", "export {};\n");
  put("e2e/support/page.ts", "export {};\n");
  put("package.json", "{}\n");
  put("web/package.json", "{}\n");
  put("package-lock.json", "{}\n");
  put("README.md", "docs\n");
  record();
}

// Spawning git is slow on the Windows runner, so only the tests that need a repository get one.
const SETUP_TIMEOUT = 30_000;

function useFiles() {
  beforeEach(seed);
  afterEach(() => rmSync(root, { recursive: true, force: true }));
}

function useRepository() {
  beforeEach(() => {
    seed();
    git("init", "-q");
    commit("base");
  }, SETUP_TIMEOUT);
  afterEach(() => rmSync(root, { recursive: true, force: true }));
}

describe("which paths the real run covers", () => {
  it.each([
    "src/index.ts",
    "src/modules/voice/talk.ts",
    "src/lib/teamspeak/client/connection.ts",
    "web/src/testing/stubs.ts",
    "web/src/App.vue",
    "e2e/real/chat.spec.ts",
    "e2e/support/poll.ts",
    "package-lock.json",
    "web/package.json",
  ])("%s asks for a run", (path) => expect(isFingerprinted(path)).toBe(true));

  it.each([
    RESULT_FILE,
    "src/modules/voice/talk.test.ts",
    "web/src/testSupport/stubs.ts",
    "src/lib/teamspeak/testing/loopbackServer.ts",
    "src/lib/opus/testing/index.ts",
    "web/src/testSetup.ts",
    "src/lib/opus/AGENTS.md",
    "e2e/real/.identities.json",
    "e2e/fixtures/index.ts",
    "docs/architecture.md",
    ".github/workflows/ci.yml",
    "test/realRun.test.ts",
  ])("%s does not", (path) => expect(isFingerprinted(path)).toBe(false));
});

describe("fingerprint", () => {
  useFiles();

  it("is the same for the same inputs and changes with a covered file", () => {
    const before = realRunFingerprint(root);
    expect(realRunFingerprint(root)).toBe(before);
    put("src/index.ts", "export const a = 2;\n");
    expect(realRunFingerprint(root)).not.toBe(before);
  });

  it("ignores the result file, unit tests, test helpers, docs and the identities of the suite", () => {
    const before = realRunFingerprint(root);
    put(RESULT_FILE, "{}");
    put("src/index.test.ts", "test");
    put("src/AGENTS.md", "docs");
    put("e2e/real/.identities.json", "{}");
    put("web/src/testSupport/stub.ts", "export {};");
    put("src/lib/teamspeak/testing/harness.ts", "export {};");
    expect(realRunFingerprint(root)).toBe(before);
  });

  it("notices a removed file", () => {
    const before = realRunFingerprint(root);
    rmSync(join(root, "web/src/main.ts"));
    expect(realRunFingerprint(root)).not.toBe(before);
  });

  it.each(["src", "web/src", "e2e/real", "e2e/support", "package.json", "package-lock.json", "web/package.json"])(
    "fails when the input %s is gone",
    (input) => {
      rmSync(join(root, input), { recursive: true });
      expect(() => realRunFingerprint(root)).toThrow(new RegExp(`${input} is an input of the real run and is missing`));
    },
  );
});

describe("gate", () => {
  useRepository();

  it("passes a change that no real run sees, even with a stale result", () => {
    put("src/index.ts", "export const a = 2;\n");
    commit("stale master");
    const base = git("rev-parse", "HEAD").toString().trim();
    put("README.md", "more docs\n");
    put("src/index.test.ts", "test");
    expect(checkRealRun(root, base)).toEqual([]);
  });

  it("fails a covered change without a new run", () => {
    put("src/index.ts", "export const a = 2;\n");
    expect(checkRealRun(root, "HEAD")).toEqual([expect.stringMatching(/is for .*, this tree is .*, and 1 changed file\(s\)/)]);
  });

  it("passes the covered change once the run recorded it", () => {
    put("src/index.ts", "export const a = 2;\n");
    record();
    expect(checkRealRun(root, "HEAD")).toEqual([]);
  });

  it("counts a deleted and a new file as changes", () => {
    rmSync(join(root, "web/src/main.ts"));
    expect(checkRealRun(root, "HEAD")).toHaveLength(1);
    git("checkout", "--", ".");
    put("src/new.ts", "export {};\n");
    expect(checkRealRun(root, "HEAD")).toHaveLength(1);
  });

  it("fails a covered change when the result file is missing", () => {
    put("src/index.ts", "export const a = 2;\n");
    rmSync(join(root, RESULT_FILE));
    expect(checkRealRun(root, "HEAD")).toEqual([expect.stringContaining(`${RESULT_FILE} is missing`)]);
  });

  it("sees a change committed after the base", () => {
    put("package-lock.json", '{"a":1}\n');
    commit("bump");
    expect(checkRealRun(root, "HEAD^")).toHaveLength(1);
  });
});

describe("a run that counts", () => {
  it("is the plain command with a config", () => {
    expect(isPlainRun(["test", "-c", "e2e/real/playwright.config.ts"])).toBe(true);
    expect(isPlainRun(["test", "--config=e2e/real/playwright.config.ts"])).toBe(true);
  });

  it.each([
    ["a spec file", ["test", "-c", "c.ts", "chat.spec.ts"]],
    ["a grep", ["test", "-c", "c.ts", "-g", "poke"]],
    ["a shard", ["test", "-c", "c.ts", "--shard=1/2"]],
    ["the failed ones only", ["test", "-c", "c.ts", "--last-failed"]],
    ["no config", ["test"]],
    ["another command", ["show-report"]],
  ])("is not one with %s", (_name, args) => expect(isPlainRun(args)).toBe(false));
});

describe("what a stale result does", () => {
  it.each(["true", "1"])("fails in CI (CI=%s)", (ci) => expect(failsOnProblems({ CI: ci })).toBe(true));

  it.each([undefined, "", "false", "0"])("only warns on a developer machine (CI=%s)", (ci) =>
    expect(failsOnProblems({ CI: ci })).toBe(false),
  );
});

describe("covered files that Prettier would change", () => {
  const check = (code: string) => {
    const dir = mkdtempSync(join(tmpdir(), "real-run-format-"));
    try {
      mkdirSync(join(dir, "src"));
      writeFileSync(join(dir, "src/a.ts"), code);
      return unformattedFiles(dir, ["src", "web/src"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it(
    "lists a file with the wrong style",
    () => {
      expect(check("const a  =  1\n")).toEqual(["src/a.ts"]);
    },
    SETUP_TIMEOUT,
  );

  it(
    "lists nothing when everything is formatted, and ignores a directory that is not there",
    () => {
      expect(check("const a = 1;\n")).toEqual([]);
    },
    SETUP_TIMEOUT,
  );
});
