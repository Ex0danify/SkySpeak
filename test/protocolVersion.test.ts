import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "../src/protocol/index.js";

const PROTOCOL_DIR = fileURLToPath(new URL("../src/protocol/", import.meta.url));

/** Printed without comments, so a reworded doc comment keeps the version and cached pages are not reloaded for it. */
function protocolFingerprint(): string {
  const printer = ts.createPrinter({ removeComments: true });
  const hash = createHash("sha256");
  const files = readdirSync(PROTOCOL_DIR, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts") && file !== "protocolVersion.ts")
    .sort();
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(join(PROTOCOL_DIR, file), "utf8"), ts.ScriptTarget.Latest);
    hash.update(`${file}\n${printer.printFile(source)}\n`);
  }
  return hash.digest("hex").slice(0, 12);
}

describe("the protocol version", () => {
  it("follows every change to the declarations in src/protocol", () => {
    const fingerprint = protocolFingerprint();
    expect(PROTOCOL_VERSION, `src/protocol changed, set PROTOCOL_VERSION in src/protocol/protocolVersion.ts to "${fingerprint}"`).toBe(
      fingerprint,
    );
  });
});
