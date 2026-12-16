import { describe, expect, it } from "vitest";
import { requiredLevelFromNotice } from "./identityLevelNotice.js";

describe("requiredLevelFromNotice", () => {
  it("reads the bare level a 519 refusal carries", () => {
    expect(requiredLevelFromNotice("24")).toBe(24);
    expect(requiredLevelFromNotice(" 8 ")).toBe(8);
  });

  it("knows nothing from other text, out-of-range numbers or none", () => {
    for (const text of ["level 24", "24 or more", "0", "161", "-3", "2.5", "", undefined])
      expect(requiredLevelFromNotice(text)).toBeUndefined();
  });
});
