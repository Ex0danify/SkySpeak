import { describe, expect, it } from "vitest";
import { isSizeChecked, sizeHint, type SizePolicy } from "../scripts/budget/sizeRules.js";

const categories = [
  { name: "data", match: ["**/i18n/*.ts"], hard: 600 },
  { name: "code", match: ["**"], hard: 400, soft: 250 },
];

function hint(lines: number, budget: SizePolicy["budget"] = {}, file = "src/a.ts") {
  return sizeHint({ categories, budget }, file, { codeLines: lines, imports: 0, functions: [] });
}

describe("size hint after an edit", () => {
  it("says nothing within the soft limit", () => {
    expect(hint(250)).toBeUndefined();
    expect(hint(600, {}, "web/i18n/de.ts")).toBeUndefined();
  });

  it("warns over the soft limit and says whether the gate will fail", () => {
    expect(hint(251)).toMatchObject({ overHard: false, message: expect.stringContaining("only files listed") });
    expect(hint(301, { "src/a.ts": 300 })?.message).toContain("back at its budget of 300");
    expect(hint(300, { "src/a.ts": 300 })?.message).toContain("gate passes");
  });

  it("marks a file over the hard limit, whatever its budget", () => {
    expect(hint(401, { "src/a.ts": 500 })).toMatchObject({ overHard: true });
    expect(hint(601, {}, "web/i18n/de.ts")).toMatchObject({ overHard: true });
  });

  it("covers the folders and file types of the size gate", () => {
    for (const file of ["src/a.ts", "test/a.ts", "e2e/a.spec.ts", "web/src/A.vue", "web/src/a.ts"])
      expect(isSizeChecked(file), file).toBe(true);
    for (const file of ["scripts/a.ts", "src/a.json", "../src/a.ts"]) expect(isSizeChecked(file), file).toBe(false);
  });
});
