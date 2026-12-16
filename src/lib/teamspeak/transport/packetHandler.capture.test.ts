import { describe, expect, it } from "vitest";
import { FIXTURES, hasCaptures, loadCapture } from "../../../../test/support/tsCaptureFixtures.js";
import { replayServerPackets as replay } from "../../../../test/support/tsCaptureReplay.js";
import { PacketType } from "./packetTypes.js";

describe.skipIf(!hasCaptures)("PacketHandler replaying the captured server side", () => {
  it("delivers every TS6 server command in order, decompressed and reassembled", () => {
    const { commands, init1, expected } = replay(FIXTURES.ts6Packets);
    // The cookie and the puzzle.
    expect(init1).toHaveLength(2);
    expect(commands.map((message) => message.payload.toString("utf8").split(" ", 1)[0])).toEqual(expected.map((message) => message.name));
    // The permission list, split over many packets and compressed.
    expect(Math.max(...commands.map((message) => message.payload.length))).toBeGreaterThan(10_000);
  });

  it("stops at a missing TS3 command instead of skipping it", () => {
    const answers = loadCapture(FIXTURES.ts3Packets).messages.filter((message) => message.direction === "s2c");
    const lost = answers[3].packetIds[0];
    const { commands, expected, handler } = replay(FIXTURES.ts3Packets, lost);
    const beforeGap = expected.filter((message) => Math.max(...message.packetIds) < lost);
    expect(beforeGap.length).toBeLessThan(expected.length);
    expect(commands.map((message) => message.payload.toString("utf8").split(" ", 1)[0])).toEqual(beforeGap.map((message) => message.name));
    expect(handler.closed).toBe(false);
  });

  it("acks every server command and answers every server ping", () => {
    const { sent } = replay(FIXTURES.ts6Packets);
    const { packets } = loadCapture(FIXTURES.ts6Packets);
    const types = (type: number) => sent.filter((datagram) => (datagram[12] & 0x0f) === type).length;
    const serverPackets = (type: number) => packets.filter((packet) => packet.direction === "s2c" && packet.type === type).length;
    expect(types(PacketType.ack)).toBe(serverPackets(PacketType.command));
    expect(types(PacketType.pong)).toBe(serverPackets(PacketType.ping));
  });
});
