import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/check-gateway-literals.mjs", import.meta.url));
let root: string;

// The script finds the repository from its own location, so it runs from a copy inside a throwaway tree.
function run() {
  return spawnSync(process.execPath, [join(root, "scripts", "check-gateway-literals.mjs")], { encoding: "utf8" });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "gateway-literals-"));
  for (const dir of ["src", "test", "e2e", "scripts"]) mkdirSync(join(root, dir), { recursive: true });
  copyFileSync(script, join(root, "scripts", "check-gateway-literals.mjs"));
  writeFileSync(join(root, "scripts", "gateway-literals-budget.json"), JSON.stringify({ files: {}, ignore: [] }));
  writeFileSync(join(root, "src", "index.ts"), "export const a = 1;\n");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("gateway literals gate", () => {
  it("passes English sources", () => {
    expect(run().status).toBe(0);
  });

  it("fails a line in another language above its budget", () => {
    // Test input in another script is written without the character itself, or the gate would flag this file.
    writeFileSync(join(root, "src", "index.ts"), `// ${String.fromCodePoint(0xfc)}bersetzen\n`);
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("src/index.ts: 1 non-English line(s) exceed budget 0");
  });

  // scripts/ holds the gate and its budget, so it cannot go missing while the gate runs.
  it.each(["src", "test", "e2e"])("fails when the scope folder %s is gone", (dir) => {
    rmSync(join(root, dir), { recursive: true });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${dir}/: in the scope of this check but missing`);
  });
});
