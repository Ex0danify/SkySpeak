import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";
import { CaptureSkipReporter } from "./test/support/captureSkipReporter.js";

const ci = process.env.CI === "true" || process.env.CI === "1";

// Templates render public assets by absolute path ("/qq-group-qr.jpg"), which the vue plugin turns into
// an import. publicDir would resolve it, but that path crashes Vite on Windows, so map it to the real file.
function publicAssets(): Plugin {
  const dir = fileURLToPath(new URL("./web/public/", import.meta.url));
  return {
    name: "test-public-assets",
    resolveId(id) {
      if (id[0] !== "/" || !/\.(jpe?g|png|svg|webp|gif|ico)$/.test(id)) return;
      const file = join(dir, id.slice(1));
      return existsSync(file) ? file : undefined;
    },
  };
}

export default defineConfig({
  test: {
    // Two tests are load-sensitive (useJoinIdentity "remember-identity", gateway admin setup): CI retries them, and the reporter marks a test that passed on retry as flaky.
    retry: ci ? 2 : 0,
    // In CI a JUnit report lands in test-results/ (gitignored) next to the console output.
    // The second reporter says how many tests were skipped for lack of recorded traffic.
    reporters: ["default", ...(ci ? ["junit"] : []), new CaptureSkipReporter({ annotate: process.env.GITHUB_ACTIONS === "true" })],
    outputFile: { junit: "test-results/junit-vitest.xml" },
    projects: [
      {
        test: {
          name: "gateway",
          environment: "node",
          include: ["src/**/*.test.ts", "test/**/*.test.ts"],
          // Disk work on the Windows runner is slow enough that ordinary tests take 4-5 s there.
          testTimeout: ci ? 15_000 : 5_000,
        },
      },
      {
        // Reuse the web app's plugins and the "@" alias.
        extends: "./web/vite.config.ts",
        plugins: [publicAssets()],
        test: {
          name: "web",
          environment: "happy-dom",
          include: ["web/src/**/*.test.ts"],
          setupFiles: ["web/src/testSetup.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts", "web/src/**/*.{ts,vue}"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
      reporter: ci ? ["text-summary", "json-summary", "lcov", "html"] : ["text-summary", "html"],
      reportsDirectory: "test-results/coverage",
      // A ratchet, each floor sits just under what CI measures, which is without recorded captures.
      // Raise a floor when coverage grows and never lower one. test/coverageAreas.test.ts keeps the globs alive.
      thresholds: {
        "src/lib/**": { lines: 90, branches: 80 },
        "src/modules/**": { lines: 90, branches: 82 },
        "src/infra/**": { lines: 97, branches: 93 },
        "src/transport/**": { lines: 88, branches: 79 },
        // Components are covered by the browser tests, so only the logic has a floor here.
        "web/src/**/*.ts": { lines: 96, branches: 89 },
      },
    },
  },
});
