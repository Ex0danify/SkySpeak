# opus

libopus built to WebAssembly, for Node.js. It has no npm dependency.

## Public API

`index.ts` is the only entry point. `index.exports.test.ts` lists every export, so any change to the API shows in its diff.

`createOpusCodec(sampleRate, channels)` returns an `OpusCodec`. `encode()` takes one frame of interleaved 16 bit PCM and returns an Opus packet, `decode()` does the reverse, `reset()` clears the codec state and `dispose()` frees its WebAssembly memory. All codecs share one WebAssembly instance, which is ready once the import resolves.

## Build

`opus.wasm` and `opusGlue.mjs` are generated and committed. `build/buildInDocker.sh` rebuilds them and needs only Docker. `build/provenance.md` records the libopus version, the build flags and the hashes of the outputs, which `opusModule.provenance.test.ts` checks. The libopus license is in `build/opusLicense.txt`.

## Tests

The tests sit beside the code and run with Vitest. In this repository, `npx vitest run src/lib/opus` runs them, and `npm run test:lib-extraction` copies the folder out and type-checks and tests it there on its own.
