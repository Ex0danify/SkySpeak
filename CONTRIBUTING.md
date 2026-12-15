# Contributing

SkySpeak lets a browser join a TeamSpeak server. It has two parts that ship together. The **gateway** in `src/` is a Node and TypeScript server that talks to TeamSpeak on one side and to the browser on the other. The **web app** in `web/` is what the user sees, built with Vue 3, Pinia and Tailwind CSS v4. Documentation for people who only want to run SkySpeak is in the [wiki](https://github.com/Ex0danify/SkySpeak/wiki).

## Words you will meet

| Word               | Meaning                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Frame, command     | A message on the WebSocket between browser and gateway. The gateway sends frames, the browser sends commands.           |
| Budget             | A limit with a list of the places that are already over it, such as file size. Those places may shrink but not grow.    |
| Ratchet            | What a budget does. It only turns one way, so a number can go down but never up, and CI fails a change that raises one. |
| Baseline           | The reference screenshots the visual tests compare against. A bot makes them on `master`, so you never commit one.      |
| Capture, recording | Traffic saved from a real TeamSpeak server for some library tests. Optional, and you make your own.                     |

## Set up

You need Node 24 (`.node-version`) and npm. Browser tests also need Chromium.

```bash
cp .env.example .env              # every deployment setting is read from .env, strictly and without defaults
npm ci                            # one lockfile for the gateway and the web workspace
npm run dev                       # gateway and Vite dev server with reload, open http://localhost:5173
```

Other devices on your network get the microphone only over HTTPS. `npm run dev:https` serves the dev server with a self-signed certificate. Open `https://<your LAN address>:5173` and accept the browser warning once. Safari on iOS may still refuse the voice connection with such a certificate.

`npm run admin:reset-password` resets a lost admin password. In Docker that is `docker compose exec skyspeak node dist/index.js reset-admin-password`.

## How to make a typical contribution

1. **Branch.** Work on a branch from `master`, never on `master` itself.
2. **Find the place.** [docs/architecture.md](docs/architecture.md) says where code lives and which way imports point. Tests sit next to the code as `name.aspect.test.ts`.
3. **Change it.** While you edit, `npm run check:fast` takes seconds. It runs the size, name and layer gates and lints the files you changed.
4. **Test what you touched.** `npx vitest run <path>` runs one file. A change the browser sees also needs `npm run build:web` and then `npm run test:e2e`. More in [docs/testing.md](docs/testing.md).
5. **Check everything.** Before you push, run `npm run build` (every static gate, then compile), `npm test`, `npm run lint` and `npm run format:check`. `npm run format` fixes formatting.
6. **Record a real-server run.** `npm run test:real` runs the whole app against a real TeamSpeak server in Docker, and you accept the server's license yourself. A change to `src/`, `web/src/` or the dependencies needs one green run, and the run leaves a result file that you commit with your change. On a branch in this repository CI fails the pull request without it. Pull requests from a fork skip that check, so as an outside contributor you can leave this step out. Details in [docs/testing-real-server.md](docs/testing-real-server.md).
7. **Open a pull request.** Its title is a [Conventional Commit](https://www.conventionalcommits.org) such as `fix(voice): keep the mute state after a reconnect`, subject in lowercase. [docs/ci-and-releases.md](docs/ci-and-releases.md) lists the types and says what CI runs.

If a check complains about a size limit, extract a piece into its own file. Please don't raise the limit. [docs/code-quality.md](docs/code-quality.md) explains how.

## What you may not need to run

- **Visual tests.** CI compares screenshots against a baseline made on its own runner, and a local run looks different because of fonts. Leave them to CI.
- **Recorded captures.** A few library tests skip without them. `npm test` says how many and CI shows a warning. You only need them when you work on `src/lib/teamspeak/`, see [docs/testing-captures.md](docs/testing-captures.md).

## Going deeper

| Read                                                       | For                                                                          |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)               | layers, naming, where a new file goes, the gates                             |
| [docs/testing.md](docs/testing.md)                         | the test commands, where tests live, writing tests, browser and visual tests |
| [docs/testing-real-server.md](docs/testing-real-server.md) | `test:real`, its license and the result file that CI checks                  |
| [docs/testing-captures.md](docs/testing-captures.md)       | recording TeamSpeak traffic for the library tests (optional)                 |
| [docs/code-quality.md](docs/code-quality.md)               | formatting, file and function limits, dead code, budgets                     |
| [docs/protocol.md](docs/protocol.md)                       | adding a frame, a command or a message code                                  |
| [docs/translations.md](docs/translations.md)               | how text works, adding a language or a string                                |
| [docs/ci-and-releases.md](docs/ci-and-releases.md)         | what CI runs, commit and PR titles, releases, dependencies                   |
| [docs/adr](docs/adr/README.md)                             | why the bigger choices were made                                             |

Coding agents start at [AGENTS.md](AGENTS.md). `check:agent-docs` fails when it or a nested one names a file or script that is gone, and when a link in any of the documents points at a file or heading that does not exist.
