import { randomBytes } from "node:crypto";
import { systemClock, type TransportClock } from "../transport/clock.js";
import { encodePacket, openPacket, parsePacket } from "../transport/packetCodec.js";
import { INIT1_PACKET_ID, MAC_BYTES, PacketFlag, PacketType } from "../transport/packetTypes.js";
import { type DatagramChannel, type DatagramChannelFactory, openUdpChannel, type UdpAddress } from "../transport/udpChannel.js";
import { init1CookieEcho, init1Start } from "./init1.js";

export interface ProbeServerOptions {
  /** Packets sent before the server counts as silent. Default 3. */
  attempts?: number;
  /** How long each packet waits for its answer. Default 1000 ms. */
  attemptTimeoutMs?: number;
  socketFactory?: DatagramChannelFactory;
  clock?: TransportClock;
  randomBytes?: (size: number) => Uint8Array;
  /** The time the first packet carries. */
  unixSeconds?: () => number;
}

/** `silent` means nothing came back, `unexpected` that something did which is not the handshake. */
export type ProbeServerResult = { answered: true; latencyMs: number } | { answered: false; reason: "silent" | "unexpected" };

/**
 * Checks that a server answers on a voice port by sending the first handshake packet. There is no login,
 * and the server keeps no state for it. `address.host` is best an IP address, a name is looked up as IPv4.
 * Rejects with a TSTransportError when the socket fails.
 */
export async function probeServer(address: UdpAddress, options: ProbeServerOptions = {}): Promise<ProbeServerResult> {
  const channel = await (options.socketFactory ?? openUdpChannel)(address);
  try {
    return await new ProbeRun(channel, options).start();
  } finally {
    channel.close();
  }
}

class ProbeRun {
  readonly #channel: DatagramChannel;
  readonly #options: ProbeServerOptions;
  readonly #clock: TransportClock;
  /** When each packet went out, by the random bytes it carried. */
  readonly #sentAt = new Map<string, number>();
  #heardOther = false;
  #timer: unknown;

  constructor(channel: DatagramChannel, options: ProbeServerOptions) {
    this.#channel = channel;
    this.#options = options;
    this.#clock = options.clock ?? systemClock;
  }

  start(): Promise<ProbeServerResult> {
    return new Promise((resolve, reject) => {
      const done = (result: ProbeServerResult) => {
        this.#clock.clearTimer(this.#timer);
        resolve(result);
      };
      this.#channel.attach({
        message: (datagram) => {
          const latencyMs = this.#latencyOf(datagram);
          if (latencyMs === undefined) this.#heardOther = true;
          else done({ answered: true, latencyMs });
        },
        error: (error) => {
          this.#clock.clearTimer(this.#timer);
          reject(error);
        },
      });
      this.#sendNext(done);
    });
  }

  #sendNext(done: (result: ProbeServerResult) => void): void {
    if (this.#sentAt.size >= (this.#options.attempts ?? 3)) {
      done({ answered: false, reason: this.#heardOther ? "unexpected" : "silent" });
      return;
    }
    // Fresh random bytes per packet, so a late answer to an earlier one still counts and is timed from that packet.
    const random = (this.#options.randomBytes ?? randomBytes)(4);
    this.#sentAt.set(Buffer.from(random).toString("hex"), this.#clock.now());
    this.#timer = this.#clock.setTimer(() => this.#sendNext(done), this.#options.attemptTimeoutMs ?? 1_000);
    const payload = init1Start(this.#options.unixSeconds?.() ?? Date.now() / 1000, random);
    const fields = { type: PacketType.init1, flags: PacketFlag.unencrypted, id: INIT1_PACKET_ID, payload };
    this.#channel.send(encodePacket("c2s", fields, undefined, Buffer.alloc(MAC_BYTES)));
  }

  /** Undefined unless the datagram answers one of our packets. */
  #latencyOf(datagram: Buffer): number | undefined {
    const packet = parsePacket("s2c", datagram);
    if (packet?.type !== PacketType.init1) return undefined;
    const payload = openPacket(packet, undefined, undefined);
    const echo = payload && init1CookieEcho(payload);
    const sentAt = echo && this.#sentAt.get(echo.toString("hex"));
    return sentAt === undefined ? undefined : this.#clock.now() - sentAt;
  }
}
