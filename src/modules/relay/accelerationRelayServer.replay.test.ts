import { createSocket, type Socket } from "node:dgram";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeFrame, encodeFrame, FrameType, jsonPayload } from "./accelerationRelayFrames.js";
import { createAccelerationRelayServer } from "./accelerationRelayServer.js";

const TOKEN = "relay-test-token-0123456789";
const SESSION_ID = 7;
const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe("acceleration relay replayed frames", () => {
  it("ignores a replayed OPEN from another address and keeps the live session", async () => {
    const { client, attacker, openPacket } = await openSession();

    attacker.send(openPacket);
    client.send(frame(FrameType.PING, 2));

    await vi.waitFor(() => expect(client.types()).toContain(FrameType.PONG));
    await delay(100);
    expect(attacker.types()).toEqual([]);
  });

  it("does not reopen a closed session from a replayed OPEN", async () => {
    const { client, attacker, openPacket } = await openSession();
    client.send(frame(FrameType.CLOSE, 2));
    await vi.waitFor(() => expect(client.types()).toContain(FrameType.CLOSE));

    attacker.send(openPacket);

    await delay(100);
    expect(attacker.types()).toEqual([]);
  });

  it("answers an OPEN that the network delivered twice only once", async () => {
    const { client, openPacket } = await openSession();

    client.send(openPacket);
    client.send(frame(FrameType.PING, 2));

    await vi.waitFor(() => expect(client.types()).toContain(FrameType.PONG));
    await delay(100);
    expect(client.types()).toEqual([FrameType.OPEN_OK, FrameType.PONG]);
  });

  it("forwards a replayed DATA frame only once", async () => {
    const { client, target } = await openSession();
    const first = frame(FrameType.DATA, 2, "first");

    client.send(first);
    client.send(first);
    client.send(frame(FrameType.DATA, 3, "second"));

    await vi.waitFor(() => expect(target.received).toContain("second"));
    expect(target.received).toEqual(["first", "second"]);
  });

  it("still forwards a DATA frame that a later one overtook", async () => {
    const { client, target } = await openSession();

    client.send(frame(FrameType.DATA, 3, "second"));
    client.send(frame(FrameType.DATA, 2, "first"));

    await vi.waitFor(() => expect(target.received).toEqual(["second", "first"]));
  });

  it("is not stalled by one of its own frames sent back to it", async () => {
    const { client, target } = await openSession();
    client.send(frame(FrameType.PING, 2));
    await vi.waitFor(() => expect(client.types()).toContain(FrameType.PONG));

    client.send(client.packets.at(-1)!);
    client.send(frame(FrameType.DATA, 3, "after"));

    await vi.waitFor(() => expect(target.received).toEqual(["after"]));
  });
});

async function openSession() {
  const target = await startTarget();
  const relay = await createAccelerationRelayServer({ host: "127.0.0.1", port: 0, token: TOKEN, allowPrivate: true });
  cleanups.push(() => relay.close());
  const client = await startPeer(relay.port);
  const attacker = await startPeer(relay.port);
  const openPacket = encodeFrame(FrameType.OPEN, SESSION_ID, 1, jsonPayload({ targetHost: "127.0.0.1", targetPort: target.port }), TOKEN);
  client.send(openPacket);
  await vi.waitFor(() => expect(client.types()).toEqual([FrameType.OPEN_OK]));
  return { target, client, attacker, openPacket };
}

async function startPeer(relayPort: number) {
  const socket = await bindLoopback();
  const packets: Buffer[] = [];
  socket.on("message", (packet) => packets.push(packet));
  return {
    packets,
    types: () => packets.map((packet) => decodeFrame(packet)?.type),
    send: (packet: Buffer) => socket.send(packet, relayPort, "127.0.0.1"),
  };
}

async function startTarget() {
  const socket = await bindLoopback();
  const received: string[] = [];
  socket.on("message", (payload) => received.push(payload.toString()));
  return { port: socket.address().port, received };
}

async function bindLoopback(): Promise<Socket> {
  const socket = createSocket("udp4");
  cleanups.push(() => socket.close());
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  return socket;
}

function frame(type: FrameType, sequence: number, payload = ""): Buffer {
  return encodeFrame(type, SESSION_ID, sequence, Buffer.from(payload), TOKEN);
}
