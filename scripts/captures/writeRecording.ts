import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FIXTURES } from "../../test/support/tsCaptureFixtures.js";
import type { DecodedMessage, DecodedPacket } from "./decodeCapture.js";
import type { Handshake, Recording } from "./recordSession.js";

export type ServerKind = "ts3" | "ts6";

const PACKET_FILES: Record<ServerKind, Partial<Record<Handshake, string>>> = {
  ts3: { ts3: FIXTURES.ts3Packets },
  // No test reads the second one yet, it is the path the application takes to a TS6 server.
  ts6: { ts6: FIXTURES.ts6Packets, ts3: "ts6LegacyPackets.json" },
};
const SESSION_FILES: Record<ServerKind, string> = { ts3: FIXTURES.ts3Session, ts6: FIXTURES.ts6Session };

const packetRow = (packet: DecodedPacket) => ({
  direction: packet.direction,
  packetId: String(packet.packetId),
  type: String(packet.type),
  flags: String(packet.flags),
  raw: packet.raw.toString("hex"),
  keyKind: packet.keyKind,
  key: packet.key?.toString("hex"),
  nonce: packet.nonce?.toString("hex"),
  plain: packet.plain?.toString("hex"),
  fakeMac: packet.fakeMac?.toString("hex"),
});

const messageRow = ({ direction, name, packetIds, compressed }: DecodedMessage) => ({
  direction,
  name,
  packetIds,
  compressed,
  dropped: false,
});

/** Writes the fixture files of one recording and returns their names. */
export function writeRecording(folder: string, server: ServerKind, recording: Recording): string[] {
  const { handshake, packets, messages, vectors, schedule } = recording;
  const written: string[] = [];
  const write = (name: string, value: unknown) => {
    writeFileSync(join(folder, name), `${JSON.stringify(value, null, 2)}\n`);
    written.push(name);
  };
  mkdirSync(folder, { recursive: true });

  write(PACKET_FILES[server][handshake]!, { packets: packets.map(packetRow), messages: messages.map(messageRow) });
  if (handshake === server) write(SESSION_FILES[server], { commands: messages.map(({ direction, text }) => ({ direction, text })) });
  if (schedule) write(FIXTURES.ts6Schedule, { entries: schedule });

  // Each handshake owns one section of the shared file.
  const vectorFile = join(folder, FIXTURES.handshakeVectors);
  const known = existsSync(vectorFile) ? (JSON.parse(readFileSync(vectorFile, "utf8")) as object) : {};
  write(FIXTURES.handshakeVectors, { ...known, ...vectors });
  return written;
}
