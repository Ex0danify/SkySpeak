import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/ci-summary.mjs", import.meta.url));

let dir: string;

/** What the script prints for one report holding these test cases. */
function summaryOf(cases: string, onGitHub = false): string {
  writeFileSync(join(dir, "junit-e2e.xml"), `<testsuites><testsuite>${cases}</testsuite></testsuites>`);
  return execFileSync(process.execPath, [script, dir], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_ACTIONS: onGitHub ? "true" : "", GITHUB_JOB: "e2e" },
  });
}

const passed = '<testcase name="opens the room" classname="room.spec.ts" time="1"></testcase>';
const failed = [
  '<testcase name="joins" classname="join.spec.ts" time="1">',
  '<failure message="boom" type="FAILURE"><![CDATA[Error: not joined]]></failure>',
  '<rerunFailure message="boom" type="FAILURE"><stackTrace>again</stackTrace></rerunFailure>',
  "</testcase>",
].join("");
const flaky = [
  '<testcase name="saves the setting" classname="settings.spec.ts" time="1">',
  '<flakyFailure message="Timed out" type="FAILURE"><stackTrace>Error: first try only</stackTrace></flakyFailure>',
  "</testcase>",
].join("");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ci-summary-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("ci-summary", () => {
  it("says nothing when every test passed on the first try", () => {
    expect(summaryOf(passed, true)).toBe("");
  });

  it("lists a failed test with its file and message, and does not call it flaky", () => {
    const summary = summaryOf(passed + failed);
    expect(summary).toContain("### e2e: 1 of 2 tests failed");
    expect(summary).toContain("join.spec.ts · joins");
    expect(summary).toContain("Error: not joined");
    expect(summary).not.toContain("retry");
  });

  it("lists a test that passed only on a retry, with the error of the first try", () => {
    const summary = summaryOf(passed + flaky);
    expect(summary).toContain("### e2e: 1 of 2 tests passed only on a retry");
    expect(summary).toContain("settings.spec.ts · saves the setting");
    expect(summary).toContain("Error: first try only");
    expect(summary).not.toContain("tests failed");
  });

  it("marks the run with a warning on GitHub when a test was flaky", () => {
    expect(summaryOf(flaky, true)).toContain("::warning title=Flaky tests::1 e2e test passed only on a retry");
    expect(summaryOf(flaky)).not.toContain("::warning");
  });
});
