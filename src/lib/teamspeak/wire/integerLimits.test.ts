import { describe, expect, it } from "vitest";
import { isU16, MAX_U64 } from "./integerLimits.js";

describe("integer limits", () => {
  it("takes every whole number from 0 to 65535 as a u16", () => {
    expect([0, 1, 0xffff].every(isU16)).toBe(true);
    expect([-1, 0x1_0000, 1.5, Number.NaN, Infinity].some(isU16)).toBe(false);
  });

  it("makes the u64 maximum the largest value that fits in 64 bits", () => {
    expect(BigInt.asUintN(64, MAX_U64)).toBe(MAX_U64);
    expect(BigInt.asUintN(64, MAX_U64 + 1n)).toBe(0n);
  });
});
