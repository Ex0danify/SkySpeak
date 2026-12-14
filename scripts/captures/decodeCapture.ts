import {
  DUMMY_PACKET_KEY,
  DUMMY_PACKET_KEY_256,
  type PacketDirection,
  type PacketKey,
  type PacketKeySchedule,
} from "../../src/lib/teamspeak/crypto/packetKeys.js";
import { type PacketPart, takeMessage } from "../../src/lib/teamspeak/transport/fragmenter.js";
import { openPacket, type ParsedPacket, parsePacket } from "../../src/lib/teamspeak/transport/packetCodec.js";
import { INIT1_MAC, PacketFlag, PacketType } from "../../src/lib/teamspeak/transport/packetTypes.js";
import { decompressQuickLz } from "../../src/lib/teamspeak/transport/quickLz.js";

const MAX_MESSAGE_BYTES = 1024 * 1024;

export interface Datagram {
  direction: PacketDirection;
  raw: Buffer;
}

export type KeyKind = "dummy128" | "dummy256" | "session128" | "session256";

export interface DecodedPacket {
  direction: PacketDirection;
  type: number;
  flags: number;
  packetId: number;
  raw: Buffer;
  keyKind?: KeyKind;
  key?: Buffer;
  nonce?: Buffer;
  plain?: Buffer;
  fakeMac?: Buffer;
}

export interface DecodedMessage {
  direction: PacketDirection;
  name: string;
  packetIds: number[];
  compressed: boolean;
  text: string;
}

function candidateKeys(packet: ParsedPacket, session: PacketKeySchedule | undefined): [KeyKind, PacketKey][] {
  const keys: [KeyKind, PacketKey][] = [
    ["dummy128", DUMMY_PACKET_KEY],
    ["dummy256", DUMMY_PACKET_KEY_256],
  ];
  if (session) {
    // A recording is far too short for a second generation of packet ids.
    const key = session.keyFor(packet.direction, packet.type, 0, packet.id);
    keys.push([key.key.length === 16 ? "session128" : "session256", key]);
  }
  return keys;
}

/** Undefined when the datagram is not a packet, or is encrypted and no key opens it. */
function decodePacket({ direction, raw }: Datagram, session: PacketKeySchedule | undefined): DecodedPacket | undefined {
  const packet = parsePacket(direction, raw);
  if (!packet) return undefined;
  const base = { direction, type: packet.type, flags: packet.flags, packetId: packet.id, raw };
  if (packet.type === PacketType.init1) return { ...base, plain: packet.body, fakeMac: INIT1_MAC };
  if (packet.flags & PacketFlag.unencrypted) return { ...base, fakeMac: packet.mac };
  for (const [keyKind, key] of candidateKeys(packet, session)) {
    const plain = openPacket(packet, key, undefined);
    if (plain) return { ...base, keyKind, key: key.key, nonce: key.nonce, plain };
  }
  return undefined;
}

export function decodePackets(datagrams: Datagram[], session?: PacketKeySchedule): { packets: DecodedPacket[]; unopened: number } {
  const packets: DecodedPacket[] = [];
  for (const datagram of datagrams) {
    const packet = decodePacket(datagram, session);
    if (packet) packets.push(packet);
  }
  return { packets, unopened: datagrams.length - packets.length };
}

/** The commands one side sent with one packet type, put together in packet id order. */
function assemble(packets: DecodedPacket[]): DecodedMessage[] {
  const parts = new Map<number, PacketPart>();
  // The first copy wins, a resend repeats it.
  for (const { packetId, flags, plain } of packets) if (plain && !parts.has(packetId)) parts.set(packetId, { flags, payload: plain });
  const messages: DecodedMessage[] = [];
  for (const id of [...parts.keys()].sort((a, b) => a - b)) {
    if (!parts.has(id)) continue;
    const message = takeMessage(parts, id, MAX_MESSAGE_BYTES);
    if (!message) break;
    const compressed = (message.flags & PacketFlag.compressed) !== 0;
    const text = (compressed ? decompressQuickLz(message.payload) : message.payload).toString("utf8");
    const packetIds = Array.from({ length: message.count }, (_, index) => id + index);
    messages.push({ direction: packets[0].direction, name: text.split(" ", 1)[0], packetIds, compressed, text });
  }
  return messages;
}

/** Every command of both sides, in the order their first packets went over the wire. */
export function decodeMessages(packets: DecodedPacket[]): DecodedMessage[] {
  const messages: { at: number; message: DecodedMessage }[] = [];
  for (const direction of ["c2s", "s2c"] as const) {
    for (const type of [PacketType.command, PacketType.commandLow]) {
      const own = packets.filter((packet) => packet.direction === direction && packet.type === type);
      for (const message of assemble(own)) {
        const at = packets.findIndex(
          (packet) => packet.direction === direction && packet.type === type && packet.packetId === message.packetIds[0],
        );
        messages.push({ at, message });
      }
    }
  }
  messages.sort((a, b) => a.at - b.at);
  return messages.map(({ message }) => message);
}
