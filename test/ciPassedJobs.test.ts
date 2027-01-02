import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/ci-passed-jobs.mjs", import.meta.url));

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "ci-passed-jobs-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const job = (name: string, conclusion: string | null = "success", minute = 0) => ({
  name,
  conclusion,
  started_at: `2026-01-01T10:${String(minute).padStart(2, "0")}:00Z`,
});
const shards = [1, 2, 3].map((shard) => job(`e2e (shard ${shard}/3)`));

/** The jobs the script lists as passed when the runs of the commit hold these jobs. */
function passedJobs(jobs: ReturnType<typeof job>[]): string[] {
  const file = join(dir, "jobs.json");
  writeFileSync(file, JSON.stringify(jobs));
  const output = execFileSync(process.execPath, [script, file], { encoding: "utf8", env: { ...process.env, GITHUB_OUTPUT: "" } });
  return output.trim().replace("jobs=", "").split(",").filter(Boolean).sort();
}

describe("ci-passed-jobs", () => {
  it("lists the jobs that passed", () => {
    const jobs = [job("a11y"), job("docker-smoke"), job("linux-build / linux-x64"), ...shards];

    expect(passedJobs(jobs)).toEqual(["a11y", "docker-smoke", "e2e", "linux-build"]);
  });

  it("never lists format or verify", () => {
    expect(passedJobs([job("format"), job("verify")])).toEqual([]);
  });

  it.each(["failure", "cancelled", null])("runs a job again whose latest result is %s", (conclusion) => {
    expect(passedJobs([job("visual", conclusion, 5), job("visual", "success", 1)])).toEqual([]);
  });

  it("keeps an earlier pass when a later run skipped the job", () => {
    expect(passedJobs([job("visual", "success", 1), job("visual", "skipped", 5)])).toEqual(["visual"]);
  });

  it("does not list a job that was only ever skipped", () => {
    expect(passedJobs([job("visual", "skipped"), job("linux-build", "skipped")])).toEqual([]);
  });

  it("needs every e2e shard", () => {
    expect(passedJobs(shards.slice(0, 2))).toEqual([]);
    expect(passedJobs([...shards.slice(0, 2), job("e2e (shard 3/3)", "failure")])).toEqual([]);
  });
});
