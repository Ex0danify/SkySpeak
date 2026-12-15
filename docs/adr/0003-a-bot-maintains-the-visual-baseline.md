# 0003 A bot on master maintains the visual baseline

Status: accepted

The visual tests compare screenshots, and a screenshot depends on fonts, the Chromium build and the operating system. One made on a developer machine does not match one made on the CI runner, so a baseline committed by a contributor would either fail in CI or hide real changes.

After every merge to `master`, `visual-baseline.yml` rebuilds the screenshots on the CI runner image and commits them to `e2e/visual/baseline/` with `[skip ci]`. The `require-ci` rule rejects a push without a green check, so the bot pushes with a token whose owner may bypass it. A pull request's `visual` job then compares against that baseline on the same runner image.

Nobody commits or edits a baseline by hand. A pull request that changes the look on purpose gets the `visual-change` label, which skips the comparison, and the baseline is rebuilt after the merge. A refactor never gets the label, so for a refactor the job shows that no pixel moved. A labelled pull request has no automated visual review, so its description carries before and after screenshots.

Locally `npm run test:visual` works against an ignored baseline in `.snapshots/`, which only matches the machine that made it.

`master` now has bot commits titled `baseline(visual): ...`, which the release notes hide. A change labelled by mistake goes through unchecked, and if the runner image changes its fonts, the next rebuild moves every screenshot at once.
