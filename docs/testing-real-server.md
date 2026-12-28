# Real-server tests

`npm run test:real` runs the whole app against a real TeamSpeak 6 server in Docker. It is the only suite that shows SkySpeak still works with TeamSpeak, and it is not optional for most code changes. A change to `src/`, `web/src/` or the dependencies needs a recorded green run before it can merge, which covers nearly every code change. CI can't run the suite, because a person has to accept the server's license. It checks the record instead, see [The result file](#the-result-file).

The check is skipped in CI for pull requests from forks, Dependabot and release-please, since nobody can run Docker for them. On a branch in this repository, CI fails the pull request without the record.

## Running the suite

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
- It only complains when your change touches `src/`, `web/src/`, `e2e/real/`, `e2e/support/` or a `package.json` or lockfile, and the file does not match the tree. Unit tests, test helpers (`web/src/testSupport/` and the `testing/` folder of a lib in `src/lib/`), docs and the result file itself don't count.
- On your machine that is a warning, so you don't need a real run for every edit. CI (`CI=true`) fails the pull request, so run the suite once before it is ready.
- Run `npm run format` first. A run is not recorded while Prettier would still change a file in those folders, which keeps the `format` job in CI from invalidating the file afterwards.
- Commit the new file with your change. Never edit it by hand, and rebase or update the branch without a new run only when nothing under those paths changed.
