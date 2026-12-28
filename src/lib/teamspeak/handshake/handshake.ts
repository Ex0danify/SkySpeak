import { randomBytes } from "node:crypto";
import type { Identity } from "../crypto/identity.js";
import type { RsaPuzzleOptions } from "../crypto/rsaPuzzle.js";
import { abortReason } from "../errors/abortReason.js";
import { HandshakeError, TeamSpeakTransportError } from "../errors/teamSpeakErrors.js";
import { systemClock, type TransportClock } from "../transport/clock.js";
import type { TransportLogger } from "../transport/logger.js";
import { type CommandMessage, PacketHandler, type PacketHandlerOptions, type VoicePacket } from "../transport/packetHandler.js";
import { PacketType } from "../transport/packetTypes.js";
import type { DatagramChannel } from "../transport/udpChannel.js";
import type { CommandRow } from "../wire/commandRows.js";
import { parseCommand } from "../wire/commandText.js";
import { parseU16 } from "../wire/commandValues.js";
import { serverErrorFromRow } from "../wire/serverErrorRow.js";
import { buildClientInit, buildClientInitIv, type ClientInitOptions } from "./clientInit.js";
import { answerInit1, INIT1_LAYOUT, init1Start, Init1Step } from "./init1.js";
import type { ExpandOptions, HandshakeFlavor } from "./handshakeFlavor.js";
import { ts3Handshake } from "./ts3Handshake.js";
import { ts6Handshake } from "./ts6Handshake.js";

/** The handshake's default, and the connection's for the handshake and the welcome together. */
export const CONNECT_TIMEOUT_MS = 20_000;
const ALPHA_BYTES = 10;
const INIT1_RANDOM_BYTES = 4;

/** `auto` follows the version profile: the `ts6` profile means the `ts6` handshake, anything else `ts3`. */
export type HandshakeMode = "ts3" | "ts6" | "auto";

export interface HandshakeOptions extends ClientInitOptions {
  identity: Identity;
  /** Which handshake to drive. Default `ts3`. */
  handshake?: HandshakeMode;
  /** The whole handshake up to `initserver`. Default 20 s. */
  timeoutMs?: number;
  signal?: AbortSignal;
  transport?: PacketHandlerOptions;
  puzzle?: RsaPuzzleOptions;
  randomBytes?: (size: number) => Buffer;
  unixSeconds?: () => number;
  /** For tests that play the server. */
  testSeams?: Pick<ExpandOptions, "ephemeralSeed" | "deriveServerKey">;
}

// `auto` keys off the named `ts6` profile. An explicit `version` carries no such hint, so pick the
// handshake with `handshake` directly when overriding the version.
function resolveFlavor(options: HandshakeOptions): HandshakeFlavor {
  let mode = options.handshake ?? "ts3";
  if (mode === "auto") mode = options.versionProfile === "ts6" ? "ts6" : "ts3";
  return mode === "ts6" ? ts6Handshake : ts3Handshake;
}

/** Where the connection's traffic goes once the handshake is through. */
export interface ConnectionEvents {
  /** Right on `initserver`, before any command that follows it. */
  established?(connection: HandshakeConnection): void;
  command(message: CommandMessage): void;
  voice?(packet: VoicePacket): void;
  closed(error: TeamSpeakTransportError | undefined): void;
}

export interface HandshakeConnection {
  handler: PacketHandler;
  clientId: number;
  /** The `initserver` row: server properties, our nickname and id. */
  initServer: CommandRow;
}

type Step = "init1" | "initivexpand2" | "clientinit";
type RunState = "handshake" | "connected" | "failed";

interface Settle {
  resolve(connection: HandshakeConnection): void;
  reject(error: Error): void;
}

/** One handshake: Init1 with the puzzle, the proof exchange, then clientinit. Every server message moves it on or ends it. */
class HandshakeRun {
  readonly #options: HandshakeOptions;
  readonly #events: ConnectionEvents;
  readonly #settle: Settle;
  readonly #clock: TransportClock;
  readonly #logger: TransportLogger | undefined;
  readonly #random: (size: number) => Buffer;
  readonly #puzzle: RsaPuzzleOptions;
  readonly #flavor: HandshakeFlavor;
  readonly #alpha: Buffer;
  readonly #clientInitIv: Buffer;
  readonly #timer: unknown;
  readonly #handler: PacketHandler;
  #init1Random: Buffer;
  #switchedKeys = false;
  #state: RunState = "handshake";
  #step: Step = "init1";
  #lastServerInit1: Buffer | undefined;
  #lastInit1: Buffer | undefined;

  constructor(channel: DatagramChannel, options: HandshakeOptions, events: ConnectionEvents, settle: Settle) {
    this.#options = options;
    this.#events = events;
    this.#settle = settle;
    this.#clock = options.transport?.clock ?? systemClock;
    this.#logger = options.transport?.logger;
    this.#random = options.randomBytes ?? randomBytes;
    this.#puzzle = { now: () => this.#clock.now(), ...options.puzzle };
    this.#flavor = resolveFlavor(options);
    this.#alpha = this.#random(ALPHA_BYTES);
    this.#clientInitIv = Buffer.from(buildClientInitIv(this.#alpha, options.identity, this.#flavor.asksForTs6));
    this.#init1Random = this.#random(INIT1_RANDOM_BYTES);
    this.#timer = this.#clock.setTimer(
      () => this.#fail(new TeamSpeakTransportError("timeout", `TeamSpeak handshake did not finish in time (at ${this.#step})`)),
      options.timeoutMs ?? CONNECT_TIMEOUT_MS,
    );
    this.#handler = new PacketHandler(
      channel,
      {
        init1: (payload) => this.#onInit1(payload),
        command: (message) => this.#onCommand(message),
        voice: (packet) => {
          if (this.#state === "connected") this.#events.voice?.(packet);
        },
        closed: (error) => this.#onClosed(error),
      },
      options.transport,
    );
  }

  start(): void {
    const { signal } = this.#options;
    if (signal?.aborted) return this.#onAbort();
    signal?.addEventListener("abort", this.#onAbort, { once: true });
    this.#handler.skipInitCommand();
    this.#startInit1();
  }

  readonly #onAbort = (): void => this.#fail(abortReason(this.#options.signal));

  #fail(error: Error): void {
    if (this.#state !== "handshake") return;
    this.#state = "failed";
    this.#cleanup();
    this.#logger?.debug({ step: this.#step }, "TeamSpeak handshake failed");
    this.#handler.close();
    this.#settle.reject(error);
  }

  #cleanup(): void {
    this.#clock.clearTimer(this.#timer);
    this.#options.signal?.removeEventListener("abort", this.#onAbort);
  }

  #sendInit1(payload: Buffer): void {
    this.#lastInit1 = payload;
    this.#handler.sendInit1(payload);
  }

  #resendInit1(): void {
    if (this.#lastInit1) this.#handler.sendInit1(this.#lastInit1);
  }

  #startInit1(): void {
    const seconds = this.#options.unixSeconds?.() ?? Date.now() / 1000;
    this.#sendInit1(init1Start(seconds, this.#init1Random));
  }

  #onInit1(payload: Buffer): void {
    if (this.#state !== "handshake" || this.#step !== "init1") return;
    // A duplicate of the last server step gets the same answer again, without solving the puzzle twice.
    if (this.#lastServerInit1?.equals(payload)) return this.#resendInit1();
    const answer = answerInit1(payload, { random: this.#init1Random, clientInitIv: this.#clientInitIv, puzzle: this.#puzzle });
    if (answer.kind === "ignore") return this.#resendInit1();
    this.#lastServerInit1 = Buffer.from(payload);
    if (answer.kind === "send") return this.#answerInit1(answer.payload);
    this.#logger?.debug({ step: this.#step }, "TeamSpeak server restarted Init1");
    this.#init1Random = this.#random(INIT1_RANDOM_BYTES);
    this.#lastServerInit1 = undefined;
    this.#startInit1();
  }

  #answerInit1(payload: Buffer): void {
    this.#sendInit1(payload);
    const solution = payload[INIT1_LAYOUT.VERSION_BYTES] === Init1Step.solution;
    if (this.#flavor.solutionKeys && !this.#switchedKeys && solution) {
      this.#switchedKeys = true;
      this.#handler.switchKeys(this.#flavor.solutionKeys());
    }
  }

  #onCommand(message: CommandMessage): void {
    if (this.#state === "connected") return this.#events.command(message);
    if (this.#state !== "handshake") return;
    try {
      this.#onHandshakeCommand(message);
    } catch (error) {
      this.#fail(error as Error);
    }
  }

  #onHandshakeCommand(message: CommandMessage): void {
    if (message.type !== PacketType.command) return;
    const command = parseCommand(message.payload.toString("utf8"));
    const row = command.rows[0];
    if (command.name === "error") {
      const refusal = serverErrorFromRow(row);
      if (refusal) throw new HandshakeError(this.#step, `the server refused: ${refusal.serverMessage}`, { cause: refusal });
      return;
    }
    if (this.#step === "init1" && command.name === this.#flavor.expandCommand) return this.#onExpand(row);
    if (this.#step === "init1" && command.name?.startsWith("initiv"))
      throw new HandshakeError("initivexpand2", `unsupported handshake answer ${command.name}`);
    if (this.#step === "clientinit" && command.name === "initserver") return this.#onInitServer(row);
    this.#logger?.debug({ step: this.#step, command: command.name }, "TeamSpeak command ignored during the handshake");
  }

  #onExpand(row: CommandRow): void {
    this.#handler.stopInit1Resend();
    const { identity, testSeams } = this.#options;
    const { reply, keySwitch } = this.#flavor.accept(row, { identity, alpha: this.#alpha, ...testSeams });
    // The reply still goes out under the dummy key, clientinit is the first command under the session key.
    this.#handler.sendCommand(Buffer.from(reply));
    this.#handler.switchKeys(keySwitch);
    this.#step = "clientinit";
    this.#handler.sendCommand(Buffer.from(buildClientInit(identity, this.#options)));
  }

  #onInitServer(row: CommandRow): void {
    const clientId = parseU16(row.aclid);
    if (clientId === undefined || clientId === 0) throw new HandshakeError("initserver", "initserver has no valid aclid");
    this.#handler.clientId = clientId;
    this.#handler.startKeepAlive();
    this.#state = "connected";
    this.#cleanup();
    this.#logger?.debug({ step: "initserver", clientId }, "TeamSpeak handshake done");
    const connection = { handler: this.#handler, clientId, initServer: row };
    this.#events.established?.(connection);
    this.#settle.resolve(connection);
  }

  #onClosed(error: TeamSpeakTransportError | undefined): void {
    if (this.#state === "connected") return this.#events.closed(error);
    this.#fail(error ?? new TeamSpeakTransportError("closedByServer", "TeamSpeak connection closed during the handshake"));
  }
}

/**
 * Init1 with the puzzle, the proof exchange of the chosen handshake (`ts3`: `initivexpand2` → `clientek`,
 * `ts6`: `initivxalpha` → `clientivxalpha`), then `clientinit`, resolved by `initserver`.
 * Everything the server sends after that goes to `events` in order, nothing is lost in between.
 * A refusal rejects with a HandshakeError that keeps the server error as cause; a dead server
 * with the transport error.
 */
export function runHandshake(channel: DatagramChannel, options: HandshakeOptions, events: ConnectionEvents): Promise<HandshakeConnection> {
  return new Promise((resolve, reject) => {
    new HandshakeRun(channel, options, events, { resolve, reject }).start();
  });
}
