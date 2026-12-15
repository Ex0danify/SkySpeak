# Testing

| Command                                                           | What it runs                                                                                                     | Needs                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `npm test`                                                        | Vitest: gateway project (node) and web project (happy-dom)                                                       | nothing                                       |
| `npm run test:watch`, `test:coverage`                             | the same, watching or with a v8 report in `test-results/coverage/` and the coverage floors                       | nothing                                       |
| `npm run test:e2e`                                                | Playwright against the real gateway with a fake TeamSpeak server, desktop (1440x900) and mobile (390x844, touch) | Chromium, a fresh web build                   |
| `SKYSPEAK_TEST_TS_LICENSE=accept npm run test:real`               | Playwright, serial, real gateway and a disposable TeamSpeak 6 server in Docker                                   | Docker, internet, Chromium, a fresh web build |
| `npm run capture`                                                 | records traffic of a disposable TS6 and TS3 server for the capture tests                                         | Docker, internet, a terminal                  |
| `npm run test:visual`                                             | screenshots compared with a local baseline                                                                       | Chromium, a fresh web build, a baseline       |
| `npm run test:a11y`                                               | axe scans, keyboard, touch targets, overflow, theme flash                                                        | Chromium, a fresh web build                   |
| `npm run test:full`                                               | build the web app once, then unit, e2e, visual and a11y (not `test:real`)                                        | Chromium                                      |
| `npx tsx scripts/bench-voice-frames.ts`, `bench-webrtc-frames.ts` | manual benchmarks of the audio paths; not in CI, judge on a median of 5                                          | nothing                                       |

Before any layer that serves the frontend, run `npm run build:web`. It writes `web/dist/.build-stamp`, and the browser layers refuse to run against a bundle that no longer matches the sources. `npm run test:real` runs `npm run compile:web` first, so it needs no separate build.

## Where tests live

| Kind                                                                     | Location                                                                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Gateway unit and API tests                                               | `name.aspect.test.ts` beside the code in `src/`, cross-cutting ones (wire text, environment, identities) in `test/`   |
| Gateway test support (fake TeamSpeak server and client, gateway harness) | `test/support/`                                                                                                       |
| Web unit and component tests                                             | `*.test.ts` beside the code in `web/src/`, shared fakes in `web/src/testSupport/`                                     |
| Browser tests                                                            | `e2e/*.spec.ts`, `e2e/a11y/`, `e2e/visual/`, `e2e/real/`; fixtures in `e2e/fixtures/`, shared steps in `e2e/support/` |

Tests are never emitted into `dist/`: `tsconfig.build.json` excludes them, and the root `tsconfig.json` is the editor config that includes them.

## Coverage

`npm run test:coverage` fails when an area listed under `coverage.thresholds` in `vitest.config.ts` drops below its line or branch floor. The floors sit just under what CI measures, without recorded captures. Raise one when you add tests, never lower one to make a change pass. Web components have no floor, the browser tests cover them.

Instrumented tests are slower. On a machine with many cores, where they can run into their timeouts, add `-- --maxWorkers=4`.

## Writing tests

- **Name the rule.** A test title states the behavior it protects (`refuses a build after a source file changed`), not the function it calls.
- **See it fail first.** Break the code or the expected value once and watch the test fail for the right reason.
- **No sleeps.** Wait for a condition (`expect.poll`, Playwright auto-waiting). No retries in Vitest: a flaky unit test is a bug.
- **Deterministic.** Fixed clock (`vi.useFakeTimers()`), no dependence on your `.env`, `data/` or browser profile; temporary directories and generated identities only.
- **Locators** are roles, labels and visible text (`getByRole`, `getByLabel`). Add a `data-testid` only when nothing accessible exists.
- **A known bug** is committed twice: first the failing test marked `it.fails(...)` (Vitest) or `test.fail()` (Playwright, because `test.fixme` skips and could never turn red), then the fix, which turns it into a normal test.
- **Never touch a TeamSpeak server that is not disposable.** Do not add per-frame logging or reactive state to the voice path for a test; read the audio counters the gateway already exposes in admin session summaries.

## Browser tests

Specs import `test` and `expect` from `e2e/fixtures`, not from `@playwright/test`. The fixture gives every worker its own real gateway and points `baseURL` at it, so a test drives the browser through `page` and scripts TeamSpeak through the fake server (`addMember`, `failNext`, `holdConnects`, ...) in the same process. Members and sessions of one test stay visible to the next test of the same worker until its page closes, so pick unique nicknames. Use `test.skip(({ isMobile }) => isMobile)` for what only makes sense on one project.

`test:e2e` uses the system Chromium locally or `CHROMIUM_PATH`. With `CI=true` it uses Playwright's own Chromium, retries a failed test once and writes `test-results/junit-<layer>.xml`. A test that passed only on the retry is listed on the run's summary page, so fix it rather than rely on the retry. A failed test carries a `gateway-log` attachment, and `npx playwright show-trace <trace.zip>` shows each action, the DOM, network and console.

## Visual and accessibility tests

Never commit a baseline yourself. After each merge to `master`, a bot in CI rebuilds the screenshots in `e2e/visual/baseline/` and commits them, and a pull request's visual job compares against those. Local baselines live in `.snapshots/baseline/` and are only good on the machine and Chromium that made them. Capture the baseline from the commit you compare against, then run on your change:

```bash
npm run build:web
git switch <commit to compare against>   # build it, then:
npm run test:visual -- --update-snapshots
git switch <your change>                 # build it, then:
npm run test:visual                      # a shot fails above 0.01 % differing pixels
```

`npm run test:a11y` holds `axe.spec.ts` (every screen and state in both themes; `knownViolations.ts` lists today's exceptions and fails on a stale row, so a fix deletes its row), `keyboard.spec.ts`, `targets.spec.ts` (touch targets at 390 px, `smallTargets.ts` is a ratchet), `overflow.spec.ts` (every page and language at phone width) and `theme-flash.spec.ts`. The color tokens also have a browserless contrast test, `web/src/shared/styles/tokens.contrast.test.ts`.
