# Recorded captures

This one really is optional. You only need it when you work on `src/lib/teamspeak/`, and `npm test` passes without it. See [testing.md](testing.md) for the everyday tests.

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
