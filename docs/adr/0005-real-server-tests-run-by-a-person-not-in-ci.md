# 0005 The real-server tests are run by a person and recorded, not run in CI

Status: accepted

`npm run test:real` drives the gateway and a browser against a real TeamSpeak 6 server in Docker. It is the only suite that shows SkySpeak still works with TeamSpeak. The server's license has to be accepted by a person, so a CI job can't run it, and the repository must not accept it for everyone. A suite nobody runs on pull requests also drifts. It did, and #149 had to repair it.

So a person runs the whole suite and accepts the license. A full green run writes `e2e/real/last-run.json` with a fingerprint of the inputs, the digest of the server image it ran against, the counts and the time. `npm run check:real-run` compares that fingerprint with the change. It only complains when a change touches `src/`, `web/src/`, `e2e/real/`, `e2e/support/` or a `package.json` or lockfile. On a developer machine it is a warning and in CI it fails the pull request. Pull requests from Dependabot, release-please and forks skip it, since nobody can run Docker for them.

The suite pulls the newest `teamspeak6-server` image on every run. Nothing expires, and a server release that breaks a spec shows in the next run.

Whoever works on a branch in this repository runs the suite once before the pull request is ready and commits the new result file with the change. Nobody edits it by hand. It is not protected against a copied fingerprint, because nobody is expected to do that. After a dependency bump the file on `master` can be stale, which only blocks pull requests that touch those paths. Skipped specs count as green and are written into the file.
