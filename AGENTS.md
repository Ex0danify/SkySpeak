# SkySpeak: instructions for coding agents

SkySpeak lets a browser join TeamSpeak servers. A Node gateway (`src/`) speaks to TeamSpeak, a Vue 3 web app (`web/`) speaks to the gateway. Both ship together, so there is no code for older gateways or web apps.

| Read                                                       | For                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)               | layers, naming, where a new file goes, the gates               |
| [CONTRIBUTING.md](CONTRIBUTING.md)                         | setup, how to make a change, the guides below                  |
| [docs/testing.md](docs/testing.md)                         | tests, where they live, writing them, browser and visual tests |
| [docs/testing-real-server.md](docs/testing-real-server.md) | `test:real`, its license and the result file CI checks         |
| [docs/testing-captures.md](docs/testing-captures.md)       | recorded captures for the library tests                        |
| [docs/code-quality.md](docs/code-quality.md)               | size and function limits, budgets, dead code                   |
| [docs/protocol.md](docs/protocol.md)                       | adding a frame, a command or a message code                    |
| [docs/translations.md](docs/translations.md)               | translations, adding a language or a string                    |
| [docs/ci-and-releases.md](docs/ci-and-releases.md)         | CI, commit and pull request titles, releases, dependencies     |

Some folders have rules of their own. Read theirs before you change them: [web](web/AGENTS.md), [e2e](e2e/AGENTS.md), [src/protocol](src/protocol/AGENTS.md), [src/lib/teamspeak](src/lib/teamspeak/AGENTS.md), [src/lib/opus](src/lib/opus/AGENTS.md).

## Keep these instructions true

When your change makes a line in any `AGENTS.md` wrong, fix that line in the same pull request. Look after you move or rename something, change a command, gate, layer rule or size limit, or replace something a file tells you to reuse. The same goes for [CONTRIBUTING.md](CONTRIBUTING.md) and the pages in `docs/`.

`check:agent-docs` only catches names that are gone, not advice that stopped being true. Remove what no longer applies, and prefer naming a folder over a file.

## Commands

Run everything from the repository root.

```bash
npm ci
npm run dev              # gateway and web app with reload, needs .env (see .env.example)
```

These must pass before you call a change finished:

| Command                                    | What it does                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run build`                            | every static gate (`npm run check`), then compiles gateway and web                                                                                                                                                 |
| `npm test`                                 | Vitest, gateway and web projects                                                                                                                                                                                   |
| `npm run test:coverage`                    | the same with a coverage floor per area, CI runs it on Linux. Add `-- --maxWorkers=4` on many cores                                                                                                                |
| `npm run lint`                             | ESLint                                                                                                                                                                                                             |
| `npm run format:check`                     | Prettier, `npm run format` rewrites                                                                                                                                                                                |
| `npm run check:budget-tamper`              | no budget or suppression is looser than on `origin/master`                                                                                                                                                         |
| `npm run check:real-run`                   | a change under `src/`, `web/src/`, `e2e/real/`, `e2e/support/` or a `package.json` or lockfile has the result file of a matching `test:real` run. Only a warning on a developer machine, CI fails the pull request |
| `npm run test:e2e` and `npm run test:a11y` | for changes the browser sees, after `npm run build:web`                                                                                                                                                            |

`check:real-run` needs a full green `npm run test:real`, which writes a result file in `e2e/real/`. The person running it accepts the TeamSpeak server license, so an agent never sets `SKYSPEAK_TEST_TS_LICENSE` and never writes or edits that file. When it warns, say that a run is due before the pull request can merge, and go on.

While editing, `npm run check:fast` runs the size, name and layer gates and lints the changed files. It type-checks nothing and runs no test, so run it before you commit and the table above before you finish.

For anything else run only what you touched: `npx vitest run <path>`, or one gate by name (`npm run check:gateway-size`, `npm --prefix web run check:names`). `npm run check` lists them all.

### Known flaky tests

These can fail when the full suite runs and usually pass on their own. Run one alone before you blame your change. A test that also fails alone is a real failure.

- UDP and timing tests: `src/modules/teamspeak/teamSpeakProbe.test.ts`, `test/support/udpImpairmentProxy.test.ts`, `src/lib/teamspeak/fileTransfer/fileDownload.tcp.test.ts`.

## Where code goes

Imports point down, never up or sideways. `check:gateway-deps` and `check:deps` enforce it.

Folders are named after features. The main exception is chat, channels and moderation: web `web/src/features/room/`, gateway `src/modules/room/` and, for what has not moved there yet, `src/modules/voice/`.

- **Gateway:** `index.ts` and `relay.ts`, then `transport`, `modules`, `infra`, `config`, `shared`, `protocol`.
- **Modules,** each may import only those before it: `relay`, `teamspeak`, `identity`, `linkPreview`, `join`, `screenShare`, `room`, `voice`, `admin`.
- **Web:** `views`, then `features/room`, then `features/{voice,screenShare,join,admin,demo}`, then `features/{session,identity}`, then `shared`.

Another module or feature is imported through its `index.ts` only. Tests sit beside the code as `<name>.test.ts` or `<name>.<aspect>.test.ts`.

## File size

Gates count code lines, so blank and comment lines are free. The limits are in `scripts/budget/size-policy.json`.

|                           | Soft | Hard |
| ------------------------- | ---- | ---- |
| Code                      | 250  | 400  |
| Tests                     | 300  | 400  |
| Translations and fixtures | none | 600  |

A file over its soft limit is listed in the budget and may only shrink. No other file may cross it. **Before you add to a file above 250, extract first.**

`npm run lint` also limits functions (80 code lines, complexity 15, 5 parameters, depth 4) and imports per file (20), tests aside. What was already over is counted in `eslint-suppressions.json`. Never add to it: extract a function, or pass an options object. After fixing a violation, run `npx eslint --prune-suppressions <file>`.

A function with a suppression cannot move to another file as it is, because its entry would count as new there. Bring it under the limit as you move it. Renaming the whole file is fine.

No gate catches a unit that does too many jobs. An options object holds values that belong together, not whatever gets a function under the limit. A composable or store returns what its own job needs, and does not pass through what others already expose.

### Extraction playbook

1. Find a real seam: one concern, with few references to the rest of the file. A line count is not a seam.
2. Move it into a new sibling file named after its main export. Use a sub-folder when three or more files share a prefix or the folder passes about 16 files. A new module or feature gets an `index.ts` barrel, a sub-folder inside one has none.
3. Move the tests with the code.
4. Make a new folder with `npm run new:module -- <name> --after <module>`, `npm run new:feature -- <name> --layer feature|base` or `npm run new:folder -- <path>`. They also list it in `scripts/architecture.json`, which the layer rules read. `new:folder` only works inside a gateway module or web feature. Anywhere else, such as `src/shared/`, create the folder by hand. A new folder directly in `web/src/features/admin/` needs `--layer`.
5. Keep behaviour the same, and commit the move apart from other changes.
6. Lower the budget entry: `npm run check:gateway-size -- --update` or `npm --prefix web run check:file-size -- --update`.

## Never do this to make a gate pass

- Raise a number or add an entry in a budget or allow-list (`scripts/budget/size-policy.json`, `scripts/gateway-literals-budget.json`, `web/scripts/*-budget.json`, `web/scripts/i18n-dynamic-keys.json`, `e2e/a11y/knownViolations.ts`, ESLint suppressions).
- Lower a coverage floor or remove a coverage area in `vitest.config.ts`.
- Change a rule in a `.dependency-cruiser.cjs`, or move an entry in `scripts/architecture.json`. Listing a new folder is fine.
- Rename a file to get past the name check, or name one `utils`, `helpers`, `common` or `misc`.
- Split a file by line count.
- Let a gate skip a missing input. A gate whose input is gone fails.
- Add an `entry` or `ignore` to `knip.json` to hide dead code. An entry is only for a file that is run or loaded some way `knip` cannot see.

Loosening a budget is the maintainer's decision. Ask them for the `budget-change` label and give the reason in the pull request. Do not set it yourself.

## Ask first

- Changing `src/protocol/`. It changes `PROTOCOL_VERSION` and reloads every open browser.
- Adding a database migration (`src/infra/persistence/databaseMigrations.ts`). Released migrations are never edited.
- Changing the public API of `src/lib/teamspeak/`.
- Adding or upgrading a dependency.

## Conventions

- Work on a branch, never on `master`.
- Commit and pull request titles are [Conventional Commits](https://www.conventionalcommits.org), subject in lowercase.
- Code, comments, logs, tests and docs are English. Other languages live in the i18n files, test input in another script is written as `\u` escapes.
- Comments are rare, short and say why. No plan, step or finding ids in comments, test names or docs.
- The `visual-change` label is only for a pull request that changes the look on purpose. A refactor never carries it.
- Accessibility is a requirement: keyboard use, screen reader names, contrast, 44 px touch targets.
