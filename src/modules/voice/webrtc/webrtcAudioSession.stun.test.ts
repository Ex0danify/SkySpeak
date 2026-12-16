import dgram from "node:dgram";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RTCPeerConnection, useOPUS } from "werift";
import type { Logger } from "../../../infra/logging/logger.js";
import { WebRtcAudioSession } from "./webrtcAudioSession.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  child() {
    return logger;
  },
};

const MAPPED = { address: "203.0.113.7", port: 54_321 };
const MAGIC_COOKIE = 0x2112a442;

const open: { close(): Promise<unknown> }[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(open.splice(0).map((item) => item.close()));
});

/** Answers every binding request with MAPPED, the way a STUN server tells a gateway behind a NAT its public address. */
async function startStunServer(): Promise<{ url: string; requests: number[] }> {
  const requests: number[] = [];
  const socket = dgram.createSocket("udp4");
  open.push({ close: () => new Promise<void>((resolve) => socket.close(() => resolve())) });
  socket.on("message", (request, remote) => {
    requests.push(request.readUInt16BE(0));
    const response = Buffer.alloc(32);
    response.writeUInt16BE(0x0101, 0);
    response.writeUInt16BE(12, 2);
    response.writeUInt32BE(MAGIC_COOKIE, 4);
    request.copy(response, 8, 8, 20);
    response.writeUInt16BE(0x0020, 20);
    response.writeUInt16BE(8, 22);
    response.writeUInt8(0x01, 25);
    response.writeUInt16BE(MAPPED.port ^ (MAGIC_COOKIE >>> 16), 26);
    const ip = MAPPED.address.split(".").reduce((value, part) => value * 256 + Number(part), 0);
    response.writeUInt32BE((ip ^ MAGIC_COOKIE) >>> 0, 28);
    socket.send(response, remote.port, remote.address);
  });
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  return { url: `stun:127.0.0.1:${socket.address().port}`, requests };
}

async function negotiate(stunServers?: string[]): Promise<{ offer: string; answer: string }> {
  const session = await WebRtcAudioSession.create({
    connectionId: "stun",
    logger,
    onVoiceFrame() {},
    onVoiceActivity() {},
    ...(stunServers ? { stunServers } : {}),
  });
  const browser = new RTCPeerConnection({ iceServers: [], iceUseDefaultStunServer: false, codecs: { audio: [useOPUS()] } });
  open.push(session, browser);
  browser.addTransceiver("audio", { direction: "sendrecv" });
  await browser.setLocalDescription(await browser.createOffer());
  const offer = browser.localDescription!.sdp;
  return { offer, answer: (await session.createAnswer({ type: "offer", sdp: offer })).sdp };
}

const candidateAddresses = (sdp: string) => [...sdp.matchAll(/^a=candidate:\S+ \d+ udp \d+ (\S+) \d+ typ/gm)].map((match) => match[1]);

describe("the STUN servers of a WebRTC session", () => {
  it("asks nobody for its public address unless an operator names a server", async () => {
    const send = vi.spyOn(dgram.Socket.prototype, "send");

    const { offer, answer } = await negotiate();

    expect(answer).toContain("typ host");
    expect(answer).not.toContain("typ srflx");
    // The only traffic is towards the browser's own candidates.
    const destinations = send.mock.calls.map((call) => call[2]);
    expect(destinations.every((address) => candidateAddresses(offer).includes(String(address)))).toBe(true);
  });

  it("advertises the public address a configured server reports", async () => {
    const stun = await startStunServer();

    const { answer } = await negotiate([stun.url]);

    expect(stun.requests).toContain(0x0001);
    expect(answer).toMatch(new RegExp(`${MAPPED.address.replaceAll(".", "\\.")} ${MAPPED.port} typ srflx`));
  });
});
