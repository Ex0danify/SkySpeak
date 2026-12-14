import { randomBytes } from "node:crypto";
import { TeamSpeakConnection, type TeamSpeakConnectionOptions } from "../../src/lib/teamspeak/client/teamSpeakConnection.js";
import type { ExpandOptions } from "../../src/lib/teamspeak/handshake/handshakeFlavor.js";
import { ts3Handshake } from "../../src/lib/teamspeak/handshake/ts3Handshake.js";
import { ts6Handshake } from "../../src/lib/teamspeak/handshake/ts6Handshake.js";
import { type DatagramChannelFactory, openUdpChannel } from "../../src/lib/teamspeak/transport/udpChannel.js";
import { parseCommand } from "../../src/lib/teamspeak/wire/commandText.js";
import { type Datagram, decodeMessages, decodePackets } from "./decodeCapture.js";
import { alphaVectors, keySchedule, legacyVectors } from "./handshakeVectors.js";

const ALPHA_BYTES = 10;

export type Handshake = "ts3" | "ts6";

export interface RecordOptions extends Pick<
  TeamSpeakConnectionOptions,
  "address" | "identity" | "transport" | "testSeams" | "socketFactory"
> {
  handshake: Handshake;
  /** Runs on the connected client, to fill the recording with traffic. */
  exercise?: (connection: TeamSpeakConnection) => Promise<void>;
}

function recordingFactory(open: DatagramChannelFactory, datagrams: Datagram[]): DatagramChannelFactory {
  return async (address, signal) => {
    const channel = await open(address, signal);
    return {
      attach: (handlers) =>
        channel.attach({
          ...handlers,
          message: (datagram) => {
            datagrams.push({ direction: "s2c", raw: Buffer.from(datagram) });
            handlers.message(datagram);
          },
        }),
      send: (datagram) => {
        datagrams.push({ direction: "c2s", raw: Buffer.from(datagram) });
        channel.send(datagram);
      },
      close: () => channel.close(),
    };
  };
}

/** Derives the session keys again from the server's answer and opens everything that was recorded. */
function decodeRecording(datagrams: Datagram[], handshake: Handshake, options: ExpandOptions & { ephemeralSeed: Uint8Array }) {
  const flavor = handshake === "ts6" ? ts6Handshake : ts3Handshake;
  const answer = decodeMessages(decodePackets(datagrams).packets).find(
    (message) => message.direction === "s2c" && message.name === flavor.expandCommand,
  );
  if (!answer) throw new Error(`no ${flavor.expandCommand} in the recording`);
  const row = parseCommand(answer.text).rows[0];
  const { keys } = flavor.accept(row, options).keySwitch;
  const { packets, unopened } = decodePackets(datagrams, keys);
  if (unopened > 0) throw new Error(`${unopened} of ${datagrams.length} recorded datagrams did not open with the derived keys`);
  return {
    handshake,
    packets,
    messages: decodeMessages(packets),
    vectors: handshake === "ts6" ? { alpha: alphaVectors(row, options) } : { legacy: legacyVectors(row, options) },
    schedule: handshake === "ts6" ? keySchedule(row, options) : undefined,
  };
}

export type Recording = ReturnType<typeof decodeRecording>;

/** Connects with the given handshake and returns everything that went over the wire, decrypted. */
export async function recordSession(options: RecordOptions): Promise<Recording> {
  const { handshake, address, identity, transport, exercise } = options;
  const datagrams: Datagram[] = [];
  const testSeams = { ...options.testSeams, ephemeralSeed: randomBytes(32) };
  let alpha: Buffer | undefined;
  const connection = new TeamSpeakConnection({
    address,
    identity,
    transport,
    testSeams,
    handshake,
    versionProfile: handshake,
    nickname: "Capture Recorder",
    // The alpha is the handshake's only random value of this length.
    randomBytes: (size) => {
      const bytes = randomBytes(size);
      if (size === ALPHA_BYTES) alpha = bytes;
      return bytes;
    },
    socketFactory: recordingFactory(options.socketFactory ?? openUdpChannel, datagrams),
  });
  try {
    await connection.connect();
    await exercise?.(connection);
  } finally {
    await connection.disconnect();
  }
  return decodeRecording(datagrams, handshake, { ...testSeams, identity, alpha: alpha! });
}
