# teamspeak

A TypeScript client for TeamSpeak 3 and 6 servers, for Node.js. It connects over UDP, keeps a model of the server's channels, clients and groups in step, sends commands, voice and whispers, and downloads files. Its only npm dependency is `@noble/curves`.

## Public API

`index.ts` is the only entry point. `index.exports.test.ts` lists every export, so any change to the API shows in its diff.

| Area          | Main exports                                                                                                                                                                                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection    | `TSConnection`: `connect()`, `command()`, `send()`, `sendVoice()`, `sendWhisper()`, the `download*()` methods and `disconnect()`, with its events in `ConnectionEventMap`. `resolveAddress` turns a host name into server addresses, through SRV records and TSDNS. `probeServer` checks that a server answers, without logging in. |
| Identities    | `generateIdentity`, `generateIdentityAsync` (in a worker), `upgradeIdentity`, `identityFromString`, `Identity`, `ts3Uid`, `ts6Uid`                                                                                                                                                                                                  |
| Commands      | typed builders such as `clientMove`, `sendTextMessage`, `channelCreate` and `banUid`, and `buildCommand`, `parseCommand` and the value parsers for anything without one                                                                                                                                                             |
| Session state | `connection.session` is a read-only `SessionView` of `SessionServer`, `SessionChannel`, `SessionClient` and `SessionGroup` records. `SessionEvent` says what changed.                                                                                                                                                               |
| Voice         | `VoiceCodec`, `VoiceEvent`, `WhisperTargets` and `MAX_WHISPER_TARGETS`                                                                                                                                                                                                                                                              |
| Errors        | `TSError` and its subclasses, `TSErrorId` for the server's error ids                                                                                                                                                                                                                                                                |
| Lower level   | `runHandshake`, `CommandTracker`, `CommandScheduler`, `FloodBudget`, `VERSION_PROFILES`, the avatar and icon file paths                                                                                                                                                                                                             |

The handshake mode (`ts3` or `ts6`) and the version profile choose between the two server generations.

Everything that touches the outside world can be passed in: the UDP socket (`socketFactory`, a `DatagramChannelFactory`), the TCP connection for file transfers, DNS lookups, random bytes, the clock and the logger. A test can connect over a simulated link on a manual clock.

## Tests

The tests sit beside the code as `<name>.<aspect>.test.ts` and run with Vitest. The fakes they share are in `testing/`: a simulated link with loss, delay and reordering, a manual clock, a loopback server that plays the server side of the handshake and a short welcome, session scripts and a loader for recorded traffic. `testing/` is not part of the build.

A few tests replay recorded server traffic from a `captures/` folder beside the nearest `package.json`. Without it they skip, so a green run may not have run them.

In this repository, `npx vitest run src/lib/teamspeak` runs the tests, and `npm run test:lib-extraction` copies the folder out and type-checks and tests it there with only its own dependencies. `npm run capture` records the traffic, see `docs/testing-captures.md`.
