import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertFreshBuild } from "../e2e/support/buildStamp";
// @ts-expect-error untyped build script
import { writeBuildStamp } from "../scripts/build-stamp.mjs";

// The web folder sits inside a parent that stands for the repository root, like web/ does.
let repository: string;
let web: string;

function put(path: string, content: string) {
  const full = join(web, path);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content);
}

beforeEach(() => {
  repository = mkdtempSync(join(tmpdir(), "build-stamp-"));
  web = join(repository, "web");
  put("index.html", "<html></html>");
  put("package.json", "{}");
  put("../package-lock.json", "{}");
  put("tsconfig.json", "{}");
  put("vite.config.ts", "export default {};");
  put("public/robots.txt", "x");
  put("src/main.ts", "export {};");
  put("../src/protocol/index.ts", "export {};");
  put("dist/index.html", "built");
});

afterEach(() => rmSync(repository, { recursive: true, force: true }));

describe("assertFreshBuild", () => {
  it("refuses a build without a stamp", () => {
    expect(() => assertFreshBuild(web)).toThrow(/untrusted/);
  });

  it("accepts a build stamped from the current sources", () => {
    writeBuildStamp(web);
    expect(() => assertFreshBuild(web)).not.toThrow();
  });

  it("refuses a build after a source file changed", () => {
    writeBuildStamp(web);
    put("src/main.ts", "export const changed = 1;");
    expect(() => assertFreshBuild(web)).toThrow(/stale.*npm --prefix web run build/);
  });

  it("refuses a build after a source file was added", () => {
    writeBuildStamp(web);
    put("src/new.ts", "export {};");
    expect(() => assertFreshBuild(web)).toThrow(/stale/);
  });

  it("refuses a build after the wire protocol changed, which the web compiles", () => {
    writeBuildStamp(web);
    put("../src/protocol/index.ts", "export const changed = 1;");
    expect(() => assertFreshBuild(web)).toThrow(/stale/);
  });

  it.each(["src", "public", "index.html", "package.json", "../package-lock.json", "tsconfig.json", "vite.config.ts", "../src/protocol"])(
    "fails when the build input %s is gone",
    (input) => {
      rmSync(join(web, input), { recursive: true });
      expect(() => writeBuildStamp(web)).toThrow(/is missing, update INPUTS/);
    },
  );

  it("ignores output and dependencies, which are not build inputs", () => {
    writeBuildStamp(web);
    put("dist/extra.js", "x");
    put("node_modules/dep/index.js", "x");
    expect(() => assertFreshBuild(web)).not.toThrow();
  });

  it("ignores test files, which the bundle never contains", () => {
    writeBuildStamp(web);
    put("src/main.test.ts", "x");
    put("src/testSupport/fake.ts", "x");
    put("src/testSetup.ts", "x");
    put("../src/protocol/protocolCodes.test.ts", "x");
    put("../src/protocol/AGENTS.md", "x");
    expect(() => assertFreshBuild(web)).not.toThrow();
  });
});
