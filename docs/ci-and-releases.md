# CI, commits and releases

## CI

`.github/workflows/ci.yml` runs `format:check`, lint, `check`, `check:budget-tamper` and `check:real-run` in the `verify` job, which is the only job that runs the static gates (the others just compile). Pull requests from this repository first get their Prettier fixes committed by the `format` job, which ends the run, since the push starts a new one. `verify` comes next and every other job waits for it, since fixing a failure starts the pipeline again anyway. CI then runs `test:e2e` in three shards, `test:a11y` in its own job, `test:visual` against the baseline, `compile` and the unit tests with a packaged smoke test on Linux and Windows, and a Docker health smoke test. Linux runs the unit tests as `test:coverage`, so the coverage floors gate the merge. Windows runs only the gateway tests. The `require-ci` ruleset on `master` merges a pull request only when its `ci-pass` check is green and its branch is up to date with `master`, so every commit on `master` was tested as it is. When another pull request lands first, use **Update branch** and let CI run again. The release-please pull request only changes version numbers, so it runs just `verify`. `release.yml` runs `check` before it publishes and the same unit tests before it packages, and boots the amd64 and arm64 Docker images before it pushes them. A manual run of `release.yml` on a branch builds and checks everything and publishes nothing. `test:real` never runs in CI, only the check that its result file matches the change.

## Commits, pull requests and releases

Pull requests are squash-merged and the pull request title becomes the commit message, so it has to be a [Conventional Commit](https://www.conventionalcommits.org): `type(scope): subject`, subject in lowercase. `.github/workflows/pr-title.yml` checks it. The types are:

- `feat` goes under Features and bumps the minor version.
- `fix` goes under Bug Fixes and bumps the patch version.
- `perf` and `revert` have their own sections.
- `refactor`, `docs`, `copy`, `style`, `test`, `build`, `ci` and `chore` are listed under Other.
- A `!` before the colon (`feat(config)!: ...`) or a `BREAKING CHANGE:` line in the description marks a breaking change. Below 1.0 it bumps the minor version.

There is no changelog file to write. `.github/workflows/release-please.yml` keeps a "release" pull request open on `master` with the next version number in `package.json`, `package-lock.json` and the image tag in `docker-compose.yml`. Merging it creates the `v*` tag and the GitHub release with the notes made from the commit titles; the tag starts `release.yml`, which attaches the Windows and Linux packages and pushes the image to Docker Hub as `ex0danify/skyspeak` (for 0.12.0 the tags `0.12.0`, `0.12` and `latest`). It logs in with the `DOCKER_HUB_PAT` secret. The settings are in `release-please-config.json`.

Dependabot titles its updates of the Docker base image `fix(docker): …`, so merging one makes a patch release and republishes the image with the base's security fixes.

## Dependencies

The gateway and the web app are two npm workspaces with one `package-lock.json` at the root. `npm ci` installs both, and a new dependency goes into the `package.json` of the package that uses it, for example `npm install <name> --workspace web`. A package both use, such as `typescript`, is declared in the root only. Versions are caret ranges, and the lockfile is what pins them, so a version only moves in a pull request. Dependabot sends one grouped pull request a week for minor and patch updates and one pull request for each major update. The shipped packages and the Docker image carry only the production dependencies of the gateway, the web app is bundled.

The libopus build in `src/lib/opus/` is not an npm package, so no bot watches it. `provenance.md` there tells how its releases are tracked.
