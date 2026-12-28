import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** How an import of this module ends. The capture skip report finds the tests that need fixtures by it. */
export const captureImport = `${basename(fileURLToPath(import.meta.url), ".ts")}.js"`;

/** The nearest folder above this file with a package.json, wherever the tests run from. */
function packageRoot(): string {
  let folder = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(folder, "package.json"))) {
    const parent = dirname(folder);
    if (parent === folder) throw new Error("No package.json above the capture loader");
    folder = parent;
  }
  return folder;
}

/** Where the recorder writes and the capture tests read: `captures/` beside the package.json. */
export const fixtureFolder = `${join(packageRoot(), "captures")}${sep}`;

export const fixtureFile = (name: string): string => `${fixtureFolder}${name}`;

export const hasFixture = (name: string): boolean => existsSync(fixtureFile(name));

export const FIXTURES = {
  ts3Packets: "ts3LegacyPackets.json",
  ts6Packets: "ts6AlphaPackets.json",
  ts6LegacyPackets: "ts6LegacyPackets.json",
  ts6Schedule: "ts6AlphaKeySchedule.json",
  handshakeVectors: "handshakeVectors.json",
  ts3Session: "ts3ServerSession.json",
  ts6Session: "ts6ServerSession.json",
} as const;

/** What the witness says while the recorder listens, so the tests know what a server has to forward. The empty frame ends the talk. */
export const WITNESS_VOICE_FRAMES: readonly Buffer[] = [1, 2, 3, 4, 5]
  .map((n) => Buffer.from([0xf8, 0xff, 0xfe, n]))
  .concat(Buffer.alloc(0));

export const CAPTURE_FILES = [FIXTURES.ts3Packets, FIXTURES.ts6Packets, FIXTURES.ts6LegacyPackets] as const;
export type CaptureFile = (typeof CAPTURE_FILES)[number];

export const hasCaptures = CAPTURE_FILES.every((file) => hasFixture(file));

export interface CapturedPacket {
  direction: "c2s" | "s2c";
  packetId: number;
  type: number;
  flags: number;
  raw: Buffer;
  /** Encrypted packets only. */
  key?: Buffer;
  nonce?: Buffer;
  plain?: Buffer;
  fakeMac?: Buffer;
}

export interface CapturedMessage {
  direction: "c2s" | "s2c";
  name: string;
  packetIds: number[];
  compressed: boolean;
}

interface RawPacket {
  direction: "c2s" | "s2c";
  packetId: number;
  type: number;
  flags: number;
  raw: string;
  key?: string;
  nonce?: string;
  plain?: string;
  fakeMac?: string;
}

const hex = (value: string | undefined) => (value === undefined ? undefined : Buffer.from(value, "hex"));

export function loadCapture(file: CaptureFile): { packets: CapturedPacket[]; messages: CapturedMessage[] } {
  const capture = JSON.parse(readFileSync(fixtureFile(file), "utf8")) as {
    packets: RawPacket[];
    messages: (CapturedMessage & { dropped: boolean })[];
  };
  return {
    packets: capture.packets.map((packet) => ({
      direction: packet.direction,
      packetId: packet.packetId,
      type: packet.type,
      flags: packet.flags,
      raw: Buffer.from(packet.raw, "hex"),
      key: hex(packet.key),
      nonce: hex(packet.nonce),
      plain: hex(packet.plain),
      fakeMac: hex(packet.fakeMac),
    })),
    messages: capture.messages.filter((message) => !message.dropped),
  };
}

/** Plaintext of every server command packet by id, first copy wins (resends are identical). */
export function serverCommandParts(packets: CapturedPacket[]): Map<number, CapturedPacket> {
  const parts = new Map<number, CapturedPacket>();
  for (const packet of packets)
    if (packet.direction === "s2c" && packet.type === 2 && packet.plain && !parts.has(packet.packetId)) parts.set(packet.packetId, packet);
  return parts;
}

export const SESSION_FILES = [FIXTURES.ts3Session, FIXTURES.ts6Session] as const;
export type SessionFile = (typeof SESSION_FILES)[number];

export const hasSessions = SESSION_FILES.every((file) => hasFixture(file));

/** Decrypted command texts of a native client session, server side only, in arrival order. */
export function loadServerCommands(file: SessionFile): string[] {
  const session = JSON.parse(readFileSync(fixtureFile(file), "utf8")) as {
    commands: { direction: "c2s" | "s2c"; text: string }[];
  };
  return session.commands.filter((command) => command.direction === "s2c").map((command) => command.text);
}
