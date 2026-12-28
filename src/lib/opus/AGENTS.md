# Opus library rules

libopus built to WebAssembly, as a standalone library.

- **Imports stay inside this folder,** plus `node:*`. No npm package, no application code, config or logging.
- **One entry point, `index.ts`.** In this repository only `src/modules/voice/voiceOpus.ts` imports it. `index.exports.test.ts` lists every export, so update it in the same change.
- **`opusGlue.mjs` and `opus.wasm` are generated.** Never edit them. Rebuild with `src/lib/opus/build/buildInDocker.sh` (needs Docker) and update the hashes in `build/provenance.md`, which `opusModule.provenance.test.ts` checks.
- **Hot path.** Encode and decode run for every audio frame. Reuse the scratch buffers and check sizes before writing into the WASM heap.
- **Project-neutral comments, test names and docs.**
- Coverage gate: 90 % lines and 80 % branches (`npm run test:coverage`).
- After a change here, run `npm run test:lib-extraction`, which type-checks and tests this folder on its own, as a package. CI runs it on Linux.
