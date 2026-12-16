import { CommandTracker } from "../../src/lib/teamspeak/command/commandTracker.js";
import { DUMMY_PACKET_KEY, type PacketKey, type PacketKeySchedule } from "../../src/lib/teamspeak/crypto/packetKeys.js";
import type { SessionEvent } from "../../src/lib/teamspeak/session/sessionEvents.js";
import { SessionState } from "../../src/lib/teamspeak/session/sessionState.js";
import { type CommandMessage, PacketHandler, type VoicePacket } from "../../src/lib/teamspeak/transport/packetHandler.js";
import { PacketFlag, PacketType } from "../../src/lib/teamspeak/transport/packetTypes.js";
import type { DatagramChannel, DatagramHandlers } from "../../src/lib/teamspeak/transport/udpChannel.js";
import { parseCommand } from "../../src/lib/teamspeak/wire/commandText.js";
import { type CaptureFile, loadCapture, loadServerCommands, type SessionFile } from "./tsCaptureFixtures.js";
import { ManualClock } from "./tsLinkSimulator.js";

/**
 * A recorded session on its way through the tracker into a `SessionState`, the real path. The recorder
 * sends one message to its channel when the welcome is over, the rest is what the witness did and then our own leave.
 */
export function startReplay(file: SessionFile) {
  const [initServer, ...rest] = loadServerCommands(file).filter((text) => !text.startsWith("initiv"));
  const start = parseCommand(initServer).rows[0];
  const session = new SessionState();
  session.start(start, Number(start.aclid));
  const events: SessionEvent[] = [];
  // The tracker drops answers to commands we did not send and hands on the rest.
  const tracker = new CommandTracker(
    { sendCommand: () => undefined },
    { notification: (command) => events.push(...session.apply(command)) },
  );
  const feed = (texts: readonly string[]) => {
    for (const text of texts) tracker.receive({ type: PacketType.command, flags: 0, payload: Buffer.from(text) });
  };
  const activityStart = rest.findIndex((text) => text.startsWith("notifytextmessage "));
  return {
    session,
    events,
    feed,
    selfId: Number(start.aclid),
    welcome: rest.slice(0, activityStart),
    activity: rest.slice(activityStart, -1),
    leave: rest[rest.length - 1],
  };
}

/** The keys the native client used, looked up per packet; the schedule itself is not under test here. */
class CapturedKeys implements PacketKeySchedule {
  readonly #keys = new Map<string, PacketKey>();

  constructor(packets: ReturnType<typeof loadCapture>["packets"]) {
    for (const packet of packets)
      if (packet.key && packet.nonce)
        this.#keys.set(`${packet.direction}:${packet.type}:${packet.packetId}`, { key: packet.key, nonce: packet.nonce });
  }

  keyFor(direction: string, type: number, _generation: number, id: number): PacketKey {
    return this.#keys.get(`${direction}:${type}:${id}`) ?? DUMMY_PACKET_KEY;
  }
}

/** Every server datagram of a recording through a real `PacketHandler`. `lost` is a command packet id that never arrives. */
export function replayServerPackets(file: CaptureFile, lost?: number) {
  const { packets, messages } = loadCapture(file);
  let handlers: DatagramHandlers | undefined;
  const sent: Buffer[] = [];
  const channel: DatagramChannel = {
    attach: (next) => void (handlers = next),
    send: (datagram) => void sent.push(Buffer.from(datagram)),
    close: () => undefined,
  };
  const commands: CommandMessage[] = [];
  const init1: Buffer[] = [];
  const voice: VoicePacket[] = [];
  const handler = new PacketHandler(
    channel,
    {
      command: (message) => commands.push(message),
      // A view into the datagram, which the handler may reuse.
      voice: (packet) => voice.push({ ...packet, payload: Buffer.from(packet.payload) }),
      init1: (payload) => init1.push(payload),
      closed: () => undefined,
    },
    { clock: new ManualClock() },
  );
  const fakeMac = packets.find((packet) => packet.type !== PacketType.init1 && packet.flags & PacketFlag.unencrypted)!.fakeMac!;
  handler.switchKeys({ keys: new CapturedKeys(packets), fakeMac, receiveFrom: { [PacketType.command]: 0, [PacketType.ack]: 0 } });
  const dropped = (packet: (typeof packets)[number]) => packet.type === PacketType.command && packet.packetId === lost;
  for (const packet of packets) if (packet.direction === "s2c" && !dropped(packet)) handlers!.message(packet.raw);
  const expected = messages.filter((message) => message.direction === "s2c");
  return { commands, init1, voice, sent, expected, handler };
}
