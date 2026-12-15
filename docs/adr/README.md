# Decision records

A decision record explains why something is the way it is, so nobody has to guess later or undo it by accident. Each file is short: the situation, what was decided, and what follows from it. The rules themselves live in [architecture.md](../architecture.md) and [CONTRIBUTING.md](../../CONTRIBUTING.md). These files only hold the reasons.

Write one when a choice would surprise a newcomer or when someone is likely to ask "why not the obvious way?". Number it with the next free number, keep it to one screen, and never rewrite an old one. When a decision changes, add a new record and set the old status to `superseded by NNNN`.

| Record                                                       | Decision                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| [0001](0001-gateway-modules-form-an-ordered-graph.md)        | Gateway modules import each other in one fixed order                  |
| [0002](0002-the-web-does-not-validate-frames-at-runtime.md)  | The web trusts the shared protocol types and does not validate frames |
| [0003](0003-a-bot-maintains-the-visual-baseline.md)          | A bot on master maintains the visual baseline                         |
| [0004](0004-recorded-captures-stay-out-of-the-repository.md) | Recorded TeamSpeak sessions stay out of the repository                |
| [0005](0005-real-server-tests-run-by-a-person-not-in-ci.md)  | The real-server tests are run by a person and recorded, not run in CI |
| [0006](0006-node-24-everywhere.md)                           | The tests, the packages and the Docker image all use Node 24          |
