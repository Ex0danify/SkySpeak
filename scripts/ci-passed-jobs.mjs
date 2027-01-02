// A label change starts a new CI run on a commit that may already be tested. This prints the jobs that passed on that
// commit, so the run can skip them. Anything it is not sure about is left out and runs again.
// Usage: node scripts/ci-passed-jobs.mjs [jobs.json]. Without a file it asks GitHub and needs GITHUB_TOKEN,
// GITHUB_REPOSITORY, GITHUB_RUN_ID and HEAD_SHA. Writes `jobs=,a,b,` to stdout and to $GITHUB_OUTPUT.
import { appendFileSync, readFileSync } from "node:fs";

// `format` and `verify` are missing on purpose, they run every time. The result of `verify` depends on the labels.
const SINGLE_JOBS = ["a11y", "visual", "docker-smoke", "security-audit"];
// A reusable workflow reports its jobs as "caller / job".
const CALLED_WORKFLOWS = ["linux-build", "windows-build"];
const SHARD = /^e2e \(shard (\d+)\/(\d+)\)$/;

/** The latest result of every job name. A skipped job says nothing about the commit, so it never replaces one. */
function latestResults(jobs) {
  const latest = new Map();
  const ran = jobs.filter((job) => job.conclusion !== "skipped");
  for (const job of ran.sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
    latest.set(job.name, job.conclusion);
  }
  return latest;
}

const allPassed = (results, names) => names.length > 0 && names.every((name) => results.get(name) === "success");

function shardsPassed(results) {
  const shards = [...results.keys()].map((name) => SHARD.exec(name)).filter(Boolean);
  const total = Number(shards[0]?.[2] ?? 0);
  const expected = Array.from({ length: total }, (_, index) => `e2e (shard ${index + 1}/${total})`);
  return allPassed(results, expected);
}

function passedJobs(jobs) {
  const results = latestResults(jobs);
  const names = [...results.keys()];
  const passed = SINGLE_JOBS.filter((name) => allPassed(results, [name]));
  for (const caller of CALLED_WORKFLOWS) {
    const called = names.filter((name) => name.startsWith(`${caller} / `));
    if (allPassed(results, called)) passed.push(caller);
  }
  if (shardsPassed(results)) passed.push("e2e");
  return passed;
}

async function listAll(path, field) {
  const items = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}&per_page=100&page=${page}`;
    const response = await fetch(url, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
    const batch = (await response.json())[field];
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

async function jobsOfCommit() {
  const runs = await listAll(`actions/workflows/ci.yml/runs?event=pull_request&head_sha=${process.env.HEAD_SHA}`, "workflow_runs");
  const jobs = [];
  for (const run of runs) {
    if (String(run.id) === process.env.GITHUB_RUN_ID) continue;
    jobs.push(...(await listAll(`actions/runs/${run.id}/jobs?filter=all`, "jobs")));
  }
  return jobs;
}

const file = process.argv[2];
const jobs = file ? JSON.parse(readFileSync(file, "utf8")) : await jobsOfCommit();
const line = `jobs=,${passedJobs(jobs).join(",")},\n`;
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line);
process.stdout.write(line);
