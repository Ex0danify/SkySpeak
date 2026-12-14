import { globSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import config from "../vitest.config.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const areas = Object.keys(config.test?.coverage?.thresholds ?? {});
const isSource = (file: string): boolean => file.endsWith(".ts") && !file.endsWith(".test.ts");

// Vitest passes a threshold whose glob matches no file, so a renamed folder would lose its gate unnoticed.
describe("coverage areas", () => {
  it.each(areas)("%s still matches source files", (area) => {
    expect(globSync(area, { cwd: root }).some(isSource)).toBe(true);
  });
});
