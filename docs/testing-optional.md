# Optional testing

Most changes need none of this. The tests here use Docker, the internet or a license you accept yourself. See [testing.md](testing.md) for the everyday ones.

## Recorded captures

Some TeamSpeak library tests compare the code against traffic recorded from real TS3 and TS6 servers. Without the recordings those tests skip, and `npm test` ends with a line that says how many. CI has no recordings, so there the line is a warning annotation on the run.

The recordings hold packet keys and decrypted traffic, so they are not part of the repository. You record your own:

```bash
npm run capture
```

The command downloads the newest TS6 server and the pinned TS3 server, saves their licenses to `captures/licenses/` and starts nothing until you have typed `accept` for each. Then, for one server after the other, it connects a second client, creates a few channels, records and removes the server again. The files go to `captures/`, which git ignores, and `npm test` picks them up from there.

| File                                                                     | Holds                                                                                                                                                                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ts3LegacyPackets.json`, `ts6AlphaPackets.json`, `ts6LegacyPackets.json` | the datagrams of one session, with key, nonce, plaintext and fake MAC where they apply, and the list of command messages. The last one is the TS3 handshake against a TS6 server |
| `ts6AlphaKeySchedule.json`                                               | recorded outputs of the TS6 per-packet key schedule                                                                                                                              |
| `handshakeVectors.json`                                                  | license chains, derived keys and handshake values of both protocols                                                                                                              |
| `ts3ServerSession.json`, `ts6ServerSession.json`                         | the command texts of a session                                                                                                                                                   |

A `FAILED` line means that the server no longer accepts our client, or that the derived keys do not open its packets, so record again after a server release. A recording that fails leaves the files of the run before in place, so read the output: the tests still pass against the older server. A new TS6 release can change its license or protocol, which is why you are asked every time. `SKYSPEAK_TEST_TS_IMAGE` or `SKYSPEAK_TEST_TS3_IMAGE` name another image. A TS6 beta image stops starting about two months after its release. The application speaks the TS3 handshake to every server, the TS6 handshake is only used by the recorder and the library tests.

## Real TeamSpeak server

`npm run test:real` starts `teamspeaksystems/teamspeak6-server` from `e2e/real/compose.yml` (voice on UDP 19987, WebQuery on 127.0.0.1:19080, data in a tmpfs) and removes it afterwards.

- **License.** You accept the server's license, the repository does not. Read it (`docker run --rm --entrypoint cat teamspeaksystems/teamspeak6-server /opt/tsserver/LICENSE`) and export `SKYSPEAK_TEST_TS_LICENSE=accept` yourself. Without it the run stops before starting anything.
- **Image.** Every run pulls the newest `teamspeaksystems/teamspeak6-server`, so nothing here is pinned and nothing expires. A server release that breaks a spec shows in the next run. `SKYSPEAK_TEST_TS_IMAGE` names another image or digest, for example to find out which release broke something.
- **Internet.** The server contacts `accounting2.teamspeak.com` on start, and the image is pulled.
- **Slots.** A second run or worktree sets `SKYSPEAK_TEST_TS_SLOT=n` (0 to 100); ports, compose project and network move together. Never run two against one server.
- **Flood ban.** With the server's default limits the fifth join in a row is banned. Global setup raises the antiflood points, and `flood.spec.ts` fails if that stops working.
- **Leftovers** of a killed run are removed by the next run, or by hand with `docker compose -p skyspeak-test-ts-0 down -v`.
- **Result file.** CI cannot run this suite, since a person has to accept the server's license. A full green run (plain `npm run test:real`, no file, grep, shard or `--last-failed`) writes `e2e/real/last-run.json`: a fingerprint of the inputs, the server image it ran against, the counts and the time. `npm run check:real-run`, part of `npm run check` and `check:fast`, complains when your change touches `src/`, `web/src/`, `e2e/real/`, `e2e/support/` or a `package.json` or lockfile (unit tests, docs and the result file itself do not count) and the file does not match the tree. On your machine that is a warning, so you can work on a change without a real run for every edit. CI (`CI=true`) fails the pull request, so run the suite once before it is ready. Run `npm run format` first: the run is not recorded while Prettier would still change a file in those folders, so the `format` job in CI never has anything to fix there that would invalidate the file. Run the suite, then commit the new file with your change. Never edit it by hand, and rebase or update the branch without a run only when nothing under those paths changed. Pull requests from Dependabot, release-please and forks skip the gate in CI, since nobody can run Docker for them.
