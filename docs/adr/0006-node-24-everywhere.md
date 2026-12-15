# 0006 The tests, the packages and the Docker image all use Node 24

Status: accepted

The unit tests used to run on Node 22, the Windows and Linux packages shipped whatever Node the build runner had (also 22), and the Docker image shipped Node 26. What we tested was not what we shipped.

Now everything uses Node 24. `.node-version` holds the plain major `24`, so a run takes the newest 24.x. The `setup` action and both build workflows read it, the packages ship it, the Docker base is `node:24-trixie-slim` with a pinned digest, and `engines` says `>=24.0.0`. There is no extra job for the lowest supported version, because the lowest and the shipped version are the same major.

Node 22 reaches its end of life in April 2027, which ruled it out. We chose 24 over 25 and later because 24 needs no `libatomic` and the later versions do.

The main builds now test what ships. Nothing checks that the Dockerfile matches `.node-version`, and Dependabot only moves the digest, so a new major means changing both by hand. The packages need glibc 2.28 or newer.
