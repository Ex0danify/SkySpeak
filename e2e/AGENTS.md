# Browser test rules

Adds to the root [AGENTS.md](../AGENTS.md). Full guide in [docs/testing.md](../docs/testing.md#browser-tests). Run commands from the repository root.

Every layer that serves the web app needs a fresh build first: `npm run build:web`. A stale bundle is refused. `npm run test:real` compiles the web app itself.

| Folder        | Command                                                                |
| ------------- | ---------------------------------------------------------------------- |
| `e2e/`        | `npm run test:e2e`                                                     |
| `e2e/a11y/`   | `npm run test:a11y`                                                    |
| `e2e/visual/` | `npm run test:visual`, against a baseline captured on the same machine |
| `e2e/real/`   | `npm run test:real`, needs Docker and a real TeamSpeak server          |

## Writing specs

- Import `test` and `expect` from `e2e/fixtures`, not from `@playwright/test`.
- Each worker has its own real gateway with a fake TeamSpeak server. Members and sessions stay visible to the next test of that worker until its page closes, so use unique nicknames.
- Shared steps go in `e2e/support/`, shared setup in `e2e/fixtures/`.
- Locate by role, label and visible text. Add a `data-testid` only when nothing accessible exists.
- Wait for a condition (`expect.poll`, auto-waiting). No sleeps.
- Do not patch prototypes of gateway classes. To lift a limit, pass a stand-in to `startGateway` (`joinRateLimit`, `passwordBackoff`, see `e2e/support/gatewayLimits.ts`).

## Limits

- `e2e/a11y/knownViolations.ts` and `e2e/a11y/smallTargets.ts` only shrink. A fix deletes its row.
- Never edit `e2e/visual/baseline/` by hand. CI rebuilds it after a merge.
- The TeamSpeak server license is accepted by a person. Never set `SKYSPEAK_TEST_TS_LICENSE` yourself.
- A change in `e2e/real/` or `e2e/support/` needs a new full `npm run test:real`, which rewrites `e2e/real/last-run.json`. `npm run check:real-run` warns until it has run, and CI fails the pull request. Never write or edit that file. Say that a run is due.
- Only ever test against a disposable TeamSpeak server.
