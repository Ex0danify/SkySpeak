import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { RESULT_FILE, realRunFingerprint } from "../../scripts/realRun/fingerprint";
import { unformattedFiles } from "../../scripts/realRun/formatted";
import type { RealRunResult } from "../../scripts/realRun/gate";
import { realServerFromEnv } from "./server";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** Only `playwright test -c <config>`: a file, a grep, a shard or `--last-failed` leaves specs out. */
export function isPlainRun(args: string[]): boolean {
  const [command, flag, config, ...rest] = args;
  if (command !== "test") return false;
  if (flag === "-c" || flag === "--config") return Boolean(config) && rest.length === 0;
  return Boolean(flag?.startsWith("--config=")) && config === undefined;
}

// Records a run that was complete and green, so the gate in `npm run check` can tell it was made on this tree.
export default class LastRunReporter implements Reporter {
  private passed = 0;
  private skipped = 0;
  private readonly complete = isPlainRun(process.argv.slice(2));

  onTestEnd(_test: TestCase, result: TestResult): void {
    if (result.status === "passed") this.passed++;
    else if (result.status === "skipped") this.skipped++;
  }

  onEnd(result: FullResult): void {
    if (!this.complete || result.status !== "passed" || this.passed === 0) return;
    const unformatted = unformattedFiles(root);
    if (unformatted.length) {
      console.log(`real run not recorded: Prettier would change ${unformatted.length} file(s), for example ${unformatted[0]}.`);
      console.log("Run `npm run format` and the suite again, so the format job in CI has nothing to change in what the run covered.");
      return;
    }
    const record: RealRunResult = {
      fingerprint: realRunFingerprint(root),
      image: realServerFromEnv().image,
      passed: this.passed,
      skipped: this.skipped,
      finishedAt: new Date().toISOString(),
    };
    writeFileSync(join(root, RESULT_FILE), `${JSON.stringify(record, null, 2)}\n`);
    console.log(`real run recorded in ${RESULT_FILE} (${this.passed} passed, ${this.skipped} skipped)`);
  }
}
