// Lists the failed and the flaky tests from the JUnit reports in test-results/ on the run's summary page, so a red job
// can be read without opening its log, and a green one still shows what needed a retry.
// Usage: node scripts/ci-summary.mjs [reportDir]. Writes to $GITHUB_STEP_SUMMARY, else stdout.
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "test-results";
const MAX_LISTED = 40;
const MAX_MESSAGE = 400;

const decode = (text) =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");
// eslint-disable-next-line no-control-regex
const stripAnsi = (text) => text.replace(/\u001b\[[0-9;]*m/g, "");
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attribute = (attributes, name) => {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(attributes);
  return match ? decode(match[1]) : "";
};

// Turns the text of a report into what a reader sees, cut to the first lines.
const excerpt = (text) => stripAnsi(decode(text)).trim().split("\n").slice(0, 6).join("\n").slice(0, MAX_MESSAGE);
// Playwright writes flakyFailure for a failed try of a test that passed later (`includeRetries` in its config).
const element = (body, tags) => new RegExp(`<(${tags})\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/\\1>)`).exec(body);

const failures = [];
const flaky = [];
let total = 0;
const reports = existsSync(dir) ? readdirSync(dir).filter((name) => /^junit-.*\.xml$/.test(name)) : [];
for (const report of reports) {
  const suite = report.replace(/^junit-|\.xml$/g, "");
  for (const [, attributes, , body = ""] of readFileSync(join(dir, report), "utf8").matchAll(
    /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g,
  )) {
    total++;
    const test = {
      suite,
      name: attribute(attributes, "name"),
      file: attribute(attributes, "file") || attribute(attributes, "classname"),
    };
    const failure = element(body, "failure|error");
    const retried = element(body, "flakyFailure|flakyError");
    if (failure) {
      failures.push({ ...test, detail: excerpt(failure[3] || attribute(failure[2], "message")) });
    } else if (retried) {
      const trace = /<stackTrace>([\s\S]*?)<\/stackTrace>/.exec(retried[3] ?? "");
      flaky.push({ ...test, detail: excerpt(trace?.[1] || attribute(retried[2], "message")) });
    }
  }
}

const job = process.env.GITHUB_JOB ?? "tests";

function section(tests, what) {
  if (!tests.length) return [];
  const lines = [`### ${job}: ${tests.length} of ${total} tests ${what}`, ""];
  for (const { suite, name, file, detail } of tests.slice(0, MAX_LISTED)) {
    lines.push(
      `<details><summary><b>${suite}</b> · ${escapeHtml(file ? `${file} · ${name}` : name)}</summary>`,
      "",
      "```",
      detail,
      "```",
      "",
      "</details>",
      "",
    );
  }
  if (tests.length > MAX_LISTED) lines.push(`…and ${tests.length - MAX_LISTED} more, see the job log.`, "");
  return lines;
}

const lines = [...section(failures, "failed"), ...section(flaky, "passed only on a retry")];
if (lines.length) {
  const output = lines.join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${output}\n`);
  else console.log(output);
}
// A passing job is rarely opened, so a flaky test is also flagged on the run itself.
if (flaky.length && process.env.GITHUB_ACTIONS === "true") {
  console.log(
    `::warning title=Flaky tests::${flaky.length} ${job} ${flaky.length === 1 ? "test" : "tests"} passed only on a retry, see the run summary`,
  );
}
