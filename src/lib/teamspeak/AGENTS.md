# TeamSpeak library rules

This folder is an independent library for talking to TeamSpeak 3 and 6 servers. It must stay extractable into its own package at any time.

**Belongs here:** the wire protocol and what it takes to speak it. UDP transport and reliability, crypto and identities, handshake, commands, session state, file transfer, server discovery.

**Does not belong here:** anything about the application that uses it. No application concepts, config or logging, no data shape chosen for one consumer, no workarounds named after a consumer's behaviour.

## Rules

1. **Imports stay inside this folder,** plus `node:*` and `@noble/curves`. No `process.env`, no global singletons.
2. **The consumer adapts to the library, never the reverse.** The model uses TeamSpeak's names. Mapping into another shape happens in the consumer.
3. **Generic API.** A new function must make sense to any TeamSpeak client author.
4. **Dependencies are injected:** clock, UDP socket, random numbers, TCP and DNS. Logging goes through a logger interface passed in.
5. **One public entry point, `index.ts`.** Its exports are the package API. Export deliberately and ask first. Removing or renaming one is a breaking change. `index.exports.test.ts` lists every export, so update it in the same change.
6. **Self-contained tests.** Fakes, fixtures and other test helpers go in `testing/`, which the build leaves out. Code outside this folder imports them through `testing/index.ts`.
7. **Project-neutral comments, test names and docs.** Do not name the application or its parts.

## Layers

`errors`, `wire`, `crypto`, `transport`, `handshake`, `command`, `session`, `client`, `testing`: a folder imports only folders before it, so only tests import `testing`. `discovery` and `fileTransfer` import `errors` and `wire` only, and only `client` imports them. A new folder goes into the lists of `scripts/architecture.json`.

## Tests

Line coverage of 90 % and branch coverage of 80 % are required for the libraries (`npm run test:coverage`). After a change here, run `npm run test:lib-extraction`. It copies this folder out with a `package.json` of its own and only `@noble/curves`, then type-checks and tests it there. CI runs it on Linux. Tests that need recorded server traffic skip until it has been recorded (`npm run capture`), so a green run may not have run them. The recorder asks a person to accept the server licenses. Never answer those questions yourself.
