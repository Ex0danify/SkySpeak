/// <reference types="node" />
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findLevelOffset, securityLevel, zeroBits } from "@/features/identity/offsetSearch";

// The reference is the gateway's own rule, written out with Node's SHA-1.
function levelOf(publicKey: string, offset: bigint): number {
  const digest = createHash("sha1").update(publicKey).update(offset.toString()).digest();
  const first = digest.findIndex((byte) => byte !== 0);
  if (first < 0) return 160;
  let bit = 0;
  while ((digest[first] & (1 << bit)) === 0) bit++;
  return first * 8 + bit;
}

function firstAtLevel(publicKey: string, start: bigint, level: number): bigint {
  let offset = start;
  while (levelOf(publicKey, offset) < level) offset++;
  return offset;
}

describe("findLevelOffset", () => {
  it("finds the same offset as Node's SHA-1 for keys that leave every tail length, and across digit rollovers", () => {
    for (let length = 1; length <= 130; length += 3) {
      const publicKey = randomBytes(length).toString("base64").slice(0, length);
      for (const start of [0n, 95n, 99_999n, 12_345_678_901_234_567_890n]) {
        const expected = firstAtLevel(publicKey, start, 5);
        expect(findLevelOffset({ publicKey, level: 5, start: start.toString(), count: 1 << 16 })).toBe(expected.toString());
      }
    }
  });

  it("reaches a real level on a TeamSpeak-sized key", () => {
    const publicKey = randomBytes(76).toString("base64");
    const offset = findLevelOffset({ publicKey, level: 12, start: "0", count: 1 << 20 });
    expect(levelOf(publicKey, BigInt(offset!))).toBeGreaterThanOrEqual(12);
  });

  it("answers null when no offset in the chunk reaches the level", () => {
    expect(findLevelOffset({ publicKey: "key", level: 160, start: "0", count: 1000 })).toBeNull();
  });
});

describe("securityLevel", () => {
  it("matches Node's SHA-1 for single offsets", () => {
    for (let round = 0; round < 50; round++) {
      const publicKey = randomBytes(76).toString("base64");
      const offset = BigInt(randomBytes(6).readUIntBE(0, 6));
      expect(securityLevel(publicKey, offset.toString())).toBe(levelOf(publicKey, offset));
    }
  });
});

describe("zeroBits", () => {
  it("counts whole zero bytes, then the zero bits from the low end of the first other byte", () => {
    expect(zeroBits(Int32Array.from([0x00000000, 0x08000000, 0, 0, 0]))).toBe(32 + 3);
    expect(zeroBits(Int32Array.from([0x01000000, 0, 0, 0, 0]))).toBe(0);
    expect(zeroBits(new Int32Array(5))).toBe(160);
  });
});
