import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const folder = new URL("./", import.meta.url);

function recordedHash(provenance: string, file: string): string | undefined {
  const row = provenance.split("\n").find((line) => line.startsWith(`| \`${file}\``));
  return row?.match(/`([0-9a-f]{64})`/)?.[1];
}

function hashOf(file: string): string {
  const bytes = readFileSync(new URL(file, folder));
  // A checkout with CRLF conversion changes the text file, the binary is never touched.
  const content = file.endsWith(".mjs") ? Buffer.from(bytes.toString("utf8").replaceAll("\r\n", "\n")) : bytes;
  return createHash("sha256").update(content).digest("hex");
}

describe("generated libopus build outputs", () => {
  const provenance = readFileSync(new URL("build/provenance.md", folder), "utf8");

  it.each(["opus.wasm", "opusGlue.mjs"])("%s matches the hash recorded in build/provenance.md", (file) => {
    const recorded = recordedHash(provenance, file);
    expect(recorded, `no hash for ${file} in provenance.md`).toBeDefined();
    expect(hashOf(file)).toBe(recorded);
  });
});
