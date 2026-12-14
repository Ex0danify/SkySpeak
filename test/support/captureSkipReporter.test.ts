import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { TestModule, Vitest } from "vitest/node";
import { CaptureSkipReporter } from "./captureSkipReporter.js";

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));
// A real capture test, so the report notices when the way tests import the loader changes.
const captureTest = path("../../src/lib/teamspeak/crypto/eax.capture.test.ts");
const otherTest = path("./fakeTsClient.test.ts");

const testModule = (moduleId: string, skipped: number) =>
  ({ moduleId, children: { allTests: () => Array.from({ length: skipped }) } }) as unknown as TestModule;

function report(modules: TestModule[], options: { annotate?: boolean; testNamePattern?: RegExp } = {}): string {
  let output = "";
  const reporter = new CaptureSkipReporter({ annotate: options.annotate ?? false, write: (text) => (output += text) });
  reporter.onInit({ config: { testNamePattern: options.testNamePattern } } as unknown as Vitest);
  reporter.onTestRunEnd(modules);
  return output;
}

describe("capture skip report", () => {
  it("counts the skipped tests of files that need recorded traffic", () => {
    const output = report([testModule(captureTest, 3), testModule(captureTest, 2), testModule(otherTest, 4)]);

    expect(output).toContain("5 capture tests in 2 files were skipped");
  });

  it("raises a warning annotation in GitHub Actions", () => {
    expect(report([testModule(captureTest, 1)], { annotate: true })).toMatch(/^::warning title=Capture tests skipped::1 capture tests/);
  });

  it("says nothing when every capture test ran", () => {
    expect(report([testModule(captureTest, 0), testModule(otherTest, 4)])).toBe("");
  });

  it("says nothing when a name filter skipped the tests", () => {
    expect(report([testModule(captureTest, 3)], { testNamePattern: /eax/ })).toBe("");
  });
});
