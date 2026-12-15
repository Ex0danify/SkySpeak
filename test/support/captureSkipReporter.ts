import { readFileSync } from "node:fs";
import type { Reporter, TestModule, Vitest } from "vitest/node";
import { captureImport } from "./tsCaptureFixtures.js";

export interface CaptureSkipReporterOptions {
  /** Raise a GitHub Actions warning instead of printing a plain line. */
  annotate: boolean;
  write?: (text: string) => void;
}

/** Says how many tests did not run for lack of recorded traffic, which a green run would otherwise hide. */
export class CaptureSkipReporter implements Reporter {
  readonly #annotate: boolean;
  readonly #write: (text: string) => void;
  #filtered = false;

  constructor({ annotate, write = (text) => void process.stdout.write(text) }: CaptureSkipReporterOptions) {
    this.#annotate = annotate;
    this.#write = write;
  }

  onInit(vitest: Vitest): void {
    // A name filter marks every other test as skipped, so the count would say nothing about fixtures.
    this.#filtered = vitest.config.testNamePattern !== undefined;
  }

  onTestRunEnd(testModules: readonly TestModule[]): void {
    if (this.#filtered) return;
    const skipped = testModules.map(skippedForCaptures).filter((count) => count > 0);
    if (skipped.length === 0) return;
    const tests = skipped.reduce((sum, count) => sum + count, 0);
    const message = `${tests} capture tests in ${skipped.length} files were skipped, their fixtures are missing. See "Recorded captures" in docs/testing-optional.md.`;
    this.#write(this.#annotate ? `::warning title=Capture tests skipped::${message}\n` : `\n${message}\n`);
  }
}

function skippedForCaptures(testModule: TestModule): number {
  const count = [...testModule.children.allTests("skipped")].length;
  return count > 0 && readFileSync(testModule.moduleId, "utf8").includes(captureImport) ? count : 0;
}
