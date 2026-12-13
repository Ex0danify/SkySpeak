import { describe, expect, it } from "vitest";
import type { FileShape } from "../scripts/budget/codeLines.js";
import { evaluateSizes, type SizePolicy } from "../scripts/budget/sizeRules.js";

const categories = [
  { name: "data", match: ["**/i18n/*.ts"], hard: 600 },
  { name: "code", match: ["**"], hard: 400, soft: 250 },
];

function evaluate(lines: number, budget: SizePolicy["budget"] = {}, file = "src/a.ts") {
  const shape: FileShape = { codeLines: lines, imports: 0, functions: [] };
  return evaluateSizes({ categories, budget }, new Map([[file, shape]]));
}

describe("size ratchet", () => {
  it("fails a new file over the soft limit", () => {
    expect(evaluate(250).errors).toEqual([]);
    expect(evaluate(251).errors).toHaveLength(1);
  });

  it("lets a listed file shrink but not grow", () => {
    const budget = { "src/a.ts": 300 };
    expect(evaluate(300, budget).errors).toEqual([]);
    expect(evaluate(301, budget).errors[0]).toContain("budget 300");
    expect(evaluate(280, budget)).toMatchObject({ errors: [], shrunk: ["src/a.ts"] });
  });

  it("never raises or adds a budget entry", () => {
    expect(evaluate(310, { "src/a.ts": 300 }).budget).toEqual({ "src/a.ts": 300 });
    expect(evaluate(310).budget).toEqual({});
    expect(evaluate(280, { "src/a.ts": 300 }).budget).toEqual({ "src/a.ts": 280 });
    expect(evaluate(250, { "src/a.ts": 300 }).budget).toEqual({});
  });

  it("fails over the hard limit even when the budget allows it", () => {
    expect(evaluate(401, { "src/a.ts": 500 }).errors).toHaveLength(1);
  });

  it("gives data files a higher hard limit and no soft limit", () => {
    expect(evaluate(600, {}, "web/i18n/de.ts").errors).toEqual([]);
    expect(evaluate(601, {}, "web/i18n/de.ts").errors).toHaveLength(1);
  });
});
