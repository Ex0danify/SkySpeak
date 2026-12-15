# Optional testing

The two things here use Docker, the internet or a license you accept yourself, so CI can't run them. See [testing.md](testing.md) for the everyday tests.

- **Real TeamSpeak server.** A change to `src/`, `web/src/` or the dependencies needs a recorded green run before it can merge, which is nearly every code change. It is skipped in CI for pull requests from forks, Dependabot and release-please. See [The result file](#the-result-file).
- **Recorded captures.** Some TeamSpeak library tests skip without them. You only record them when you work on `src/lib/teamspeak/`.

## Real TeamSpeak server

`npm run test:real` starts `teamspeaksystems/teamspeak6-server` from `e2e/real/compose.yml` (voice on UDP 19987, WebQuery on 127.0.0.1:19080, data in a tmpfs) and removes it afterwards. It runs the real gateway against that server in a browser. Why it is a person's job and not CI's is in [ADR 0005](adr/0005-real-server-tests-run-by-a-person-not-in-ci.md).

- **License.** You accept the server's license, the repository does not. Read it (`docker run --rm --entrypoint cat teamspeaksystems/teamspeak6-server /opt/tsserver/LICENSE`) and export `SKYSPEAK_TEST_TS_LICENSE=accept` yourself. Without it the run stops before starting anything.
- **Image.** Every run pulls the newest `teamspeaksystems/teamspeak6-server`, so nothing here is pinned and nothing expires. A server release that breaks a spec shows in the next run. `SKYSPEAK_TEST_TS_IMAGE` names another image or digest, for example to find out which release broke something.
- **Internet.** The server contacts `accounting2.teamspeak.com` on start, and the image is pulled.
- **Slots.** A second run or worktree sets `SKYSPEAK_TEST_TS_SLOT=n` (0 to 100). Ports, compose project and network move together. Never run two against one server.
- **Flood ban.** With the server's default limits the fifth join in a row is banned. Global setup raises the antiflood points, and `flood.spec.ts` fails if that stops working.
- **Leftovers** of a killed run are removed by the next run, or by hand with `docker compose -p skyspeak-test-ts-0 down -v`.

## The result file

A person has to accept the server's license, so CI can't run this suite. Instead the suite leaves a record, and CI checks the record.

- A full green run writes `e2e/real/last-run.json`. That means a plain `npm run test:real`, with no file argument, grep, shard or `--last-failed`. The file holds a fingerprint of the inputs, the server image it ran against, the counts and the time.
- `npm run check:real-run` compares the fingerprint with your change. It is part of `npm run check` and `check:fast`.
- It only complains when your change touches `src/`, `web/src/`, `e2e/real/`, `e2e/support/` or a `package.json` or lockfile, and the file does not match the tree. Unit tests, docs and the result file itself don't count.
- On your machine that is a warning, so you don't need a real run for every edit. CI (`CI=true`) fails the pull request, so run the suite once before it is ready.
- Run `npm run format` first. A run is not recorded while Prettier would still change a file in those folders, which keeps the `format` job in CI from invalidating the file afterwards.
- Commit the new file with your change. Never edit it by hand, and rebase or update the branch without a new run only when nothing under those paths changed.
- Pull requests from Dependabot, release-please and forks skip the check in CI, since nobody can run Docker for them.

## Recorded captures

Some TeamSpeak library tests compare the code against traffic recorded from real TS3 and TS6 servers. Without the recordings those tests skip, and `npm test` ends with a line that says how many. CI has no recordings, so there the line is a warning annotation on the run. The recordings hold packet keys and decrypted traffic, so they are not part of the repository ([ADR 0004](adr/0004-recorded-captures-stay-out-of-the-repository.md)). You record your own:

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

When something goes wrong:

- A `FAILED` line means the server no longer accepts our client, or the derived keys don't open its packets. Record again after a server release.
- A recording that fails leaves the files of the run before in place, so read the output. The tests still pass against the older server.
- A new TS6 release can change its license or protocol, which is why you are asked every time.
- `SKYSPEAK_TEST_TS_IMAGE` or `SKYSPEAK_TEST_TS3_IMAGE` name another image. A TS6 beta image stops starting about two months after its release.
- The application speaks the TS3 handshake to every server. The TS6 handshake is only used by the recorder and the library tests.
