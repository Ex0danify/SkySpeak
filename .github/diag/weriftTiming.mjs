// Temporary diagnostic for the slow WebRTC negotiation on Windows. Remove together with diag-windows.yml.
import dgram from "node:dgram";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const base = process.env.WERIFT_BASE ?? process.cwd();
const require = createRequire(path.join(base, "noop.js"));
const { RTCPeerConnection, useOPUS } = require("werift");
const version = JSON.parse(readFileSync(path.join(base, "node_modules/werift/package.json"), "utf8")).version;
const only = process.env.ONLY;
const RANGE = [41_200, 41_240];
const ROUNDS = 3;

const ms = (start) => Math.round(performance.now() - start);
const withTimeout = (promise, label, limit = 30_000) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), limit))]);

console.log(`node ${process.version} on ${process.platform}, werift ${version}`);
for (const [nic, infos] of Object.entries(os.networkInterfaces()))
  for (const info of infos ?? []) console.log(`  nic ${nic} ${info.family} ${info.address} internal=${info.internal}`);

/** Time to bind a UDP socket of a given port on each address, and to close it again. */
async function rawBinds() {
  const addresses = [undefined];
  for (const infos of Object.values(os.networkInterfaces()))
    for (const info of infos ?? []) if (info.family === "IPv4" && !info.internal) addresses.push(info.address);
  for (const address of addresses) {
    const socket = dgram.createSocket("udp4");
    const t0 = performance.now();
    const outcome = await new Promise((resolve) => {
      socket.once("error", (error) => resolve(error.code ?? error.message));
      socket.once("listening", () => resolve("ok"));
      socket.bind({ port: RANGE[0], address });
    });
    const bound = ms(t0);
    const t1 = performance.now();
    await new Promise((resolve) => socket.close(() => resolve()));
    console.log(`raw bind ${address ?? "wildcard"}:${RANGE[0]} ${outcome} in ${bound} ms, close ${ms(t1)} ms`);
  }
}

const GATEWAY = { iceServers: [], iceUseIpv4: true, iceUseIpv6: false, iceUseTcp: false, icePortRange: RANGE };
const scenarios = {
  gateway: GATEWAY,
  noRange: { ...GATEWAY, icePortRange: undefined },
  wildcard: { ...GATEWAY, interfaceAddresses: { udp4: "0.0.0.0" } },
  bare: { iceServers: [] },
};

async function negotiate(options) {
  const browser = new RTCPeerConnection({ iceServers: [], codecs: { audio: [useOPUS()] } });
  browser.addTransceiver("audio", { direction: "sendrecv" });
  const t0 = performance.now();
  await browser.setLocalDescription(await browser.createOffer());
  const offerMs = ms(t0);
  const server = new RTCPeerConnection({ codecs: { audio: [useOPUS()] }, ...options });
  server.addTransceiver("audio", { direction: "sendrecv" });
  const t1 = performance.now();
  await server.setRemoteDescription(browser.localDescription);
  const remoteMs = ms(t1);
  const t2 = performance.now();
  const answer = await server.createAnswer();
  const answerMs = ms(t2);
  const t3 = performance.now();
  await server.setLocalDescription(answer);
  const localMs = ms(t3);
  const candidates = (server.localDescription.sdp.match(/a=candidate/g) ?? []).length;
  const t4 = performance.now();
  await Promise.all([server.close(), browser.close()]);
  return `browserOffer ${offerMs}, setRemote ${remoteMs}, createAnswer ${answerMs}, setLocal ${localMs}, close ${ms(t4)} ms, ${candidates} candidates`;
}

await rawBinds();
for (const [name, options] of Object.entries(scenarios)) {
  if (only && only !== name) continue;
  for (let round = 1; round <= ROUNDS; round++) {
    try {
      console.log(`${name} #${round}: ${await withTimeout(negotiate(options), name)}`);
    } catch (error) {
      console.log(`${name} #${round}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
process.exit(0);
