# CI, commits and releases

## What CI runs

`.github/workflows/ci.yml` runs on every pull request, in this order:

1. **`format`** commits Prettier fixes to the branch of a pull request from this repository. The push starts a new run, so the rest of this one ends here.
2. **`verify`** runs `format:check`, lint, `check`, `check:budget-tamper` and `check:real-run`. It is the only job that runs the static gates, the others just compile. Everything else waits for it, because fixing a failure starts the pipeline again anyway.
3. **The rest** runs after `verify`:
   - `test:e2e` in three shards
   - `test:a11y` in its own job
   - `test:visual` against the baseline
   - the unit tests with a packaged smoke test on Linux and Windows
   - a Docker health smoke test

Linux runs the unit tests as `test:coverage`, so the coverage floors gate the merge, and then `test:lib-extraction`, which builds and tests each library in `src/lib` on its own. Windows runs only the gateway tests. `test:real` never runs in CI. Only the check that its result file matches the change does.

The `require-ci` rule on `master` merges a pull request only when its `ci-pass` check is green and the branch is up to date with `master`, so every commit on `master` was tested as it is. `ci-pass` also fails when a job that has to run was skipped: only the release-please pull request and the `visual-change` label may skip one. When another pull request lands first, use **Update branch** and let CI run again.

Adding or removing a label starts a new run on the same commit. It waits for a run that is still going, runs `format` and `verify` again, and skips the other jobs that already passed on that commit (`scripts/ci-passed-jobs.mjs`). So adding `visual-change` only re-checks the result, and removing it runs the visual job. A new commit runs everything.

The release-please pull request only changes version numbers, so it runs just `verify`. `release.yml` runs `check` before it publishes and the unit tests before it packages. It boots the amd64 and arm64 Docker images before it pushes them. A manual run of `release.yml` on a branch builds and checks everything and publishes nothing.

## Commits and pull requests

Pull requests are squash-merged and the pull request title becomes the commit message. It has to be a [Conventional Commit](https://www.conventionalcommits.org): `type(scope): subject`, with the subject in lowercase. `.github/workflows/pr-title.yml` checks it. The type decides where the change shows up in the release notes and how the version moves:

- `feat` goes under Features and bumps the minor version.
- `fix` goes under Bug Fixes and bumps the patch version.
- `perf` and `revert` have their own sections.
- `refactor`, `docs`, `copy`, `style`, `test`, `build`, `ci` and `chore` are listed under Other.

**Breaking changes.** Put a `!` before the colon in the title, for example `feat(config)!: rename the port setting`. release-please reads the title, and the release notes then show the change as breaking without a second line that repeats it. Below 1.0 it bumps the minor version. Don't rely on a `BREAKING CHANGE:` line in the pull request description. A squash merge leaves the commit body empty, so release-please never sees it.

## Releases

There is no changelog file to write. `.github/workflows/release-please.yml` keeps a "release" pull request open on `master` with the next version number in `package.json`, `package-lock.json` and the image tag in `docker-compose.yml`. Merging it does the following:

- creates the `v*` tag and the GitHub release, with notes made from the commit titles
- starts `release.yml` through the tag, which attaches the Windows and Linux packages
- pushes the image to Docker Hub as `ex0danify/skyspeak`, for 0.12.0 the tags `0.12.0`, `0.12` and `latest`

The push logs in with the `DOCKER_HUB_PAT` secret. The settings are in `release-please-config.json`.

Dependabot titles its updates of the Docker base image `fix(docker): …`, so merging one makes a patch release and republishes the image with the base's security fixes.

## Dependencies

The gateway and the web app are two npm workspaces with one `package-lock.json` at the root. `npm ci` installs both. A new dependency goes into the `package.json` of the package that uses it, for example `npm install <name> --workspace web`. A package both use, such as `typescript`, is declared in the root only.

Versions are caret ranges, and the lockfile is what pins them, so a version only moves in a pull request. Dependabot sends one grouped pull request a week for minor and patch updates and one pull request for each major update. The shipped packages and the Docker image carry only the production dependencies of the gateway, since the web app is bundled.

Dependabot does not propose a new Node major, neither for the Docker base image nor for `@types/node`. The major is the one in `.node-version`, and moving it is a decision that changes `.node-version`, `engines`, the Docker base and `@types/node` together, with the two `ignore` entries in `.github/dependabot.yml` removed. Other major updates are not held back. A major pull request that fails because a tool does not support it yet, such as TypeScript 7 before typescript-eslint does, stays open on purpose. Dependabot rebases it, and it turns green once the tool catches up. Do not close it with "ignore this major version".

The libopus build in `src/lib/opus/` is not an npm package, so no bot watches it. `provenance.md` there tells how its releases are tracked.
