// Fails when a shipped dependency has a high or critical advisory, so a vulnerable build is never released.
// The root and web packages share one lockfile, so one production-only audit covers what ships: the runtime image and the
// bundled web dependencies. Build-only advisories in dev dependencies do not block.
import { execSync } from "node:child_process";

const BLOCK = new Set(["high", "critical"]);

let output;
try {
  output = execSync("npm audit --json --omit=dev", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (error) {
  // npm audit exits non-zero whenever it finds anything; the JSON report is still on stdout.
  output = error.stdout?.toString() ?? "";
}

let report;
try {
  report = JSON.parse(output);
} catch {
  console.error('audit-deps: could not parse "npm audit" output');
  process.exit(2);
}

const vulnerabilities = Object.values(report.vulnerabilities ?? {});
const counts = {};
for (const vulnerability of vulnerabilities) counts[vulnerability.severity] = (counts[vulnerability.severity] ?? 0) + 1;
const summary =
  Object.entries(counts)
    .map(([severity, count]) => `${count} ${severity}`)
    .join(", ") || "none";

const blocking = vulnerabilities.filter((vulnerability) => BLOCK.has(vulnerability.severity));
if (blocking.length > 0) {
  console.error(`✗ shipped dependencies: ${summary} — blocking: ${blocking.map((vulnerability) => vulnerability.name).join(", ")}`);
  console.error('\naudit-deps: high or critical advisory in shipped dependencies. Run "npm audit --omit=dev", then fix or update.');
  process.exit(1);
}
console.log(`✓ shipped dependencies: ${summary} (no high or critical)`);
console.log("audit-deps: no high or critical advisories in shipped dependencies.");
