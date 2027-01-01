import { describe, expect, it } from "vitest";
import { createLink, ManualClock, seededRandom } from "../testing/tsLinkSimulator.js";
import { TSTransportError } from "../errors/teamSpeakErrors.js";
import { encodePacket } from "../transport/packetCodec.js";
import { INIT1_PACKET_ID, MAC_BYTES, PacketFlag, PacketType } from "../transport/packetTypes.js";
import { INIT_VERSION } from "./init1.js";
import { probeServer, type ProbeServerOptions } from "./probeServer.js";

/** The server's answer to the first packet: step 1, a cookie, the client's random bytes reversed. */
function cookieStep(request: Buffer, echo = Buffer.from(request.subarray(22, 26)).reverse()): Buffer {
  const payload = Buffer.concat([Buffer.from([1]), Buffer.alloc(16), echo]);
  const fields = { type: PacketType.init1, flags: PacketFlag.unencrypted, id: INIT1_PACKET_ID, payload };
  return encodePacket("s2c", fields, undefined, Buffer.alloc(MAC_BYTES));
}

type Server = (request: Buffer, reply: (datagram: Buffer) => void, count: number) => void;

/** Runs a probe against `server` over a simulated link with 20 ms each way. */
async function probe(server: Server, options: ProbeServerOptions = {}) {
  const clock = new ManualClock();
  const link = createLink(clock);
  const received: Buffer[] = [];
  link.b.attach({
    message: (request) => {
      received.push(request);
      server(request, (datagram) => link.b.send(datagram), received.length);
    },
    error: () => undefined,
  });
  const random = seededRandom(7);
  const result = probeServer(
    { host: "192.0.2.1", port: 9987 },
    {
      attemptTimeoutMs: 100,
      clock,
      socketFactory: async () => link.a,
      randomBytes: (size) => Uint8Array.from({ length: size }, () => random() * 256),
      unixSeconds: () => 1_800_000_000,
      ...options,
    },
  );
  await new Promise((resolve) => setImmediate(resolve));
  clock.advance(10_000);
  return { result: await result, received, link };
}

const answering: Server = (request, reply) => reply(cookieStep(request));

describe("probeServer", () => {
  it("sends the first handshake packet once and reports the round trip", async () => {
    const { result, received, link } = await probe(answering, { randomBytes: () => Buffer.from([1, 2, 3, 4]) });
    expect(result).toEqual({ answered: true, latencyMs: 40 });
    expect(received).toHaveLength(1);
    const [packet] = received;
    expect(packet.subarray(0, 8).toString()).toBe("TS3INIT1");
    expect([packet.readUInt16BE(8), packet.readUInt16BE(10), packet[12]]).toEqual([101, 0, 0x88]);
    expect(packet.readUInt32BE(13)).toBe(INIT_VERSION);
    expect(packet[17]).toBe(0);
    expect(packet.readUInt32BE(18)).toBe(1_800_000_000);
    expect([...packet.subarray(22, 26)]).toEqual([1, 2, 3, 4]);
    expect(link.a.closed).toBe(true);
  });

  it("reports silence after every attempt, each with its own random bytes", async () => {
    const { result, received } = await probe(() => undefined);
    expect(result).toEqual({ answered: false, reason: "silent" });
    expect(new Set(received.map((packet) => packet.subarray(22, 26).toString("hex"))).size).toBe(3);
  });

  it("asks again when a packet gets no answer", async () => {
    const { result, received } = await probe((request, reply, count) => {
      if (count === 2) reply(cookieStep(request));
    });
    expect(result).toEqual({ answered: true, latencyMs: 40 });
    expect(received).toHaveLength(2);
  });

  it("times a late answer from the packet it belongs to", async () => {
    let first: Buffer | undefined;
    const { result } = await probe((request, reply, count) => {
      first ??= request;
      if (count === 2) reply(cookieStep(first));
    });
    expect(result).toEqual({ answered: true, latencyMs: 140 });
  });

  it.each([
    ["another service", () => Buffer.from("HTTP/1.1 400 Bad Request\r\n\r\n")],
    ["our own packet back", (request: Buffer) => request],
    ["other random bytes", (request: Buffer) => cookieStep(request, Buffer.from([9, 9, 9, 9]))],
    ["a cut off answer", (request: Buffer) => cookieStep(request).subarray(0, 30)],
  ])("does not take %s for the answer", async (_name, answer) => {
    const { result } = await probe((request, reply) => reply(answer(request)));
    expect(result).toEqual({ answered: false, reason: "unexpected" });
  });

  it("rejects with the socket's error", async () => {
    const failure = new TSTransportError("socketError", "UDP socket failed");
    const channel = {
      attach: (handlers: { error(error: TSTransportError): void }) => handlers.error(failure),
      send: () => undefined,
      close: () => undefined,
    };
    await expect(probeServer({ host: "192.0.2.1", port: 9987 }, { socketFactory: async () => channel })).rejects.toBe(failure);
  });
});
