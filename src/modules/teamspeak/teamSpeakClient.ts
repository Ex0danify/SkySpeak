import { EventEmitter } from "node:events";
import {
  clientMove,
  clientPoke,
  clientUpdate,
  generateIdentity,
  sendTextMessage,
  TextMessageTarget,
  type Identity,
  type PermissionEntry,
  type VoiceCodec,
} from "../../lib/teamspeak/index.js";
import type { TsClientVersion } from "../../config/env.js";
import type { Logger } from "../../infra/logging/logger.js";
import { describeTSError, normalizeTSError } from "./errors/errors.js";
import type { TSChatScope, TSGroup } from "./teamSpeakMessages.js";
import { InputMuteSync } from "./inputMuteSync.js";
import { OutputMuteSync } from "./outputMuteSync.js";
import { sendStreamCommand } from "./teamSpeakStreamCommand.js";
import { ConnectionBackend } from "./connection/connectionBackend.js";
import { TSModeration } from "./teamSpeakModeration.js";
import { TSChannels } from "./teamSpeakChannels.js";
import { resolveClientVersion } from "./clientVersion.js";
import { runInitialSync } from "./initialSync.js";
import type { SendOptions, TSBackend, TSBackendEvents, TSBackendFactory, TSClientAvatar } from "./teamSpeakBackend.js";
import type { TSProtocol } from "./teamSpeakProtocol.js";
import type { TSTarget } from "../../shared/teamSpeakTarget.js";
import { createAccelerationRelayClient, type AccelerationRelayClient, type AccelerationRelayOptions } from "../relay/index.js";

export interface TSClientOptions {
  target: TSTarget;
  nickname: string;
  serverPassword?: string;
  defaultChannel?: string;
  channelPassword?: string;
  identity?: Identity;
  acceleration?: AccelerationRelayOptions;
  clientVersion?: TsClientVersion;
}

export type { TSClientAvatar };
export type * from "./teamSpeakMessages.js";

const createDefaultBackend: TSBackendFactory = (options, logger) => new ConnectionBackend(options, logger);

export type TSClientEvents = TSBackendEvents & { connected: [clientId: number] };

const TEXT_TARGET_MODES = { private: TextMessageTarget.client, channel: TextMessageTarget.channel, server: TextMessageTarget.server };

export class TSClient extends EventEmitter<TSClientEvents> {
  private backend: TSBackend | null = null;
  private logger: Logger;
  private readonly identity: Identity;
  private clientId = 0;
  private connected = false;
  /** The channel to return to after a reconnect, a new connection starts in the default one. */
  private preferredChannelId = 0n;
  private accelerationClient: AccelerationRelayClient | null = null;
  // Bumped by disconnect(), a connect() already in flight gives up when it sees the change.
  private connectGeneration = 0;
  private readonly inputMute = new InputMuteSync();
  private readonly outputMute = new OutputMuteSync();

  constructor(
    private options: TSClientOptions,
    logger: Logger,
    private readonly createBackend: TSBackendFactory = createDefaultBackend,
  ) {
    super();
    this.logger = logger.child({ nickname: options.nickname });
    this.identity = options.identity ?? generateIdentity(8);
  }

  /** Returns without a session when disconnect() ran first, the handshake would otherwise finish and leak a connection. */
  async connect(): Promise<void> {
    const generation = this.connectGeneration;
    this.inputMute.reset();
    this.outputMute.reset();
    // A self-closed tunnel leaves the backend on a dead local port and reports nothing, so rebuild both.
    if (this.accelerationClient?.isClosed()) await this.retireTransport();
    if (!this.backend) {
      let transportTarget = this.options.target;
      if (this.options.acceleration && !this.accelerationClient) {
        this.accelerationClient = await createAccelerationRelayClient({
          ...this.options.acceleration,
          host: this.options.target.host,
          port: this.options.target.port,
        });
        transportTarget = { host: this.accelerationClient.localHost, port: this.accelerationClient.localPort };
        if (generation !== this.connectGeneration) return this.releaseAcceleration();
      }
      this.backend = this.createBackend(
        {
          transportTarget,
          serverHost: this.options.target.host,
          nickname: this.options.nickname,
          identity: this.identity,
          serverPassword: this.options.serverPassword,
          defaultChannel: this.options.defaultChannel,
          channelPassword: this.options.channelPassword,
          ...resolveClientVersion(this.options.clientVersion),
        },
        this.logger,
      );
      this.attachBackendListeners(this.backend);
    }
    const backend = this.backend;

    try {
      await backend.connect();
    } catch (error: unknown) {
      if (generation !== this.connectGeneration) return;
      throw error;
    }
    if (generation !== this.connectGeneration) {
      await backend.disconnect();
      return;
    }

    this.clientId = backend.clientId();
    this.preferredChannelId = await runInitialSync(backend, {
      clientId: this.clientId,
      logger: this.logger,
      preferredChannelId: () => this.preferredChannelId,
    });
    this.connected = true;

    this.logger.info({ clientId: this.clientId }, "Connected to TeamSpeak");
    this.emit("connected", this.clientId);
  }

  /** A reconnect replaces the backend, whatever the old one still returns belongs to another session. */
  private async whileCurrent<T>(load: (backend: TSBackend) => Promise<T | null>): Promise<T | null> {
    const backend = this.readyBackend();
    try {
      const result = await load(backend);
      return this.backend === backend ? result : null;
    } catch (error: unknown) {
      if (this.backend !== backend) return null;
      throw error;
    }
  }

  async getClientAvatar(clientId: number, expectedUid = ""): Promise<TSClientAvatar | null> {
    return this.whileCurrent((backend) => backend.loadAvatar(clientId, expectedUid));
  }

  serverGroups(): TSGroup[] {
    return this.backend?.serverGroups() ?? [];
  }

  channelGroups(): TSGroup[] {
    return this.backend?.channelGroups() ?? [];
  }

  async getGroupIcon(iconId: number): Promise<Buffer | null> {
    return this.whileCurrent((backend) => backend.loadGroupIcon(iconId));
  }

  private attachBackendListeners(backend: TSBackend): void {
    backend.on("voiceData", (data) => this.emit("voiceData", data));
    backend.on("directorySnapshot", (snapshot) => this.emit("directorySnapshot", snapshot));
    backend.on("rawNotification", (notification) => this.emit("rawNotification", notification));
    backend.on("textMessage", (message) => this.emit("textMessage", message));
    backend.on("poked", (poke) => this.emit("poked", poke));
    backend.on("clientEnter", (info) => this.emit("clientEnter", info));
    backend.on("clientLeave", (info) => this.emit("clientLeave", info));
    backend.on("clientUpdated", (info) => this.emit("clientUpdated", info));
    backend.on("kicked", (kick) => this.emit("kicked", kick));
    backend.on("permissionsChanged", () => this.emit("permissionsChanged"));
    backend.on("groupsChanged", () => this.emit("groupsChanged"));
    backend.on("groupChanged", (change) => this.emit("groupChanged", change));

    backend.on("clientMoved", (info) => {
      if (info.id === this.clientId && info.targetChannelId !== 0n) this.preferredChannelId = info.targetChannelId;
      this.emit("clientMoved", info);
    });

    backend.on("disconnected", (err) => {
      if (this.backend !== backend) return; // a retired backend's late end must not re-enter the reconnect path
      if (err) {
        const normalized = normalizeTSError(err);
        this.logger.warn(
          {
            failureCode: normalized.code.toUpperCase(),
            failureDetail: describeTSError(normalized),
          },
          "TeamSpeak transport disconnected unexpectedly",
        );
      } else {
        this.logger.info("TeamSpeak transport disconnected");
      }
      this.connected = false;
      this.clientId = 0;
      this.emit("disconnected", err);
    });
  }

  sendVoice(data: Buffer, codec: VoiceCodec): void {
    if (!this.backend || !this.connected) return;
    this.backend.sendVoice(data, codec);
  }

  sendWhisper(data: Buffer, clientIds: number[], codec: VoiceCodec): void {
    if (!this.backend || !this.connected) return;
    const targets = [...new Set(clientIds)].filter(
      (clientId) => Number.isInteger(clientId) && clientId > 0 && clientId <= 65535 && clientId !== this.getClientId(),
    );
    if (!targets.length) throw new Error("Whisper requires at least one valid target");
    this.backend.sendWhisper(data, targets, codec);
  }

  /** Waits for the server's answer, so a refusal (a client that has left, a muted channel) reaches the sender. */
  async sendTextMessage(scope: TSChatScope, message: string, targetId = 0n): Promise<void> {
    const backend = this.readyBackend();
    await backend.command(sendTextMessage(TEXT_TARGET_MODES[scope], targetId, message), undefined, "background");
  }

  async poke(clientId: number, message: string): Promise<void> {
    await this.readyBackend().command(clientPoke(clientId, message));
  }

  moderation = (): TSModeration => new TSModeration(this.readyBackend());

  channels = (): TSChannels => new TSChannels(this.readyBackend());

  async setAway(away: boolean, message = ""): Promise<void> {
    const backend = this.readyBackend();
    await backend.command(clientUpdate({ away, awayMessage: message }), undefined, "background");
  }

  /** A reconnect joins under the new name too, so it is kept in the options as well. */
  async setNickname(nickname: string): Promise<void> {
    await this.readyBackend().command(clientUpdate({ nickname }));
    this.options.nickname = nickname;
  }

  async setInputMuted(muted: boolean): Promise<void> {
    const backend = this.readyBackend();
    await this.inputMute.setMicMuted(muted, this.muteTarget(backend), () => this.backend === backend);
  }

  /** Marks this client as deafened (or not) for everyone on the TeamSpeak server. */
  async setOutputMuted(muted: boolean): Promise<void> {
    const backend = this.readyBackend();
    await this.outputMute.setOutputMuted(muted, this.muteTarget(backend), () => this.backend === backend);
  }

  /** Accompaniment keeps the TeamSpeak input unmuted so a muted mic does not silence the shared audio. */
  async setAccompanimentActive(active: boolean): Promise<void> {
    const backend = this.readyBackend();
    await this.inputMute.setAccompanimentActive(active, this.muteTarget(backend), () => this.backend === backend);
  }

  async switchChannel(channelId: bigint, password?: string): Promise<void> {
    await this.readyBackend().command(clientMove({ clientId: this.clientId, channelId, password }));
    this.preferredChannelId = channelId;
  }

  /** The server checks both move powers. */
  async moveClient(clientId: number, channelId: bigint, password?: string): Promise<void> {
    const backend = this.readyBackend();
    if (!Number.isInteger(clientId) || clientId <= 0 || clientId > 65535) throw new Error("Invalid TeamSpeak client id");
    await backend.command(clientMove({ clientId, channelId, password }));
  }

  getClientId(): number {
    // The real client id is known during the welcome, before connect() resumes. Reading it
    // here keeps the first directory snapshot from missing the web client.
    return this.backend?.clientId() ?? this.clientId;
  }

  getProtocol(): TSProtocol | null {
    return this.backend?.protocol ?? null;
  }

  getServerName(): string {
    return this.backend?.serverName ?? "";
  }

  async execCommandWithResponse(command: string, timeoutMs = 3000): Promise<Record<string, string>[]> {
    return this.readyBackend().command(command, timeoutMs);
  }

  /** Only the trusted stream adapter builds these commands, never the browser. */
  async sendProtocolCommand(command: string, options?: SendOptions): Promise<void> {
    await sendStreamCommand(this.readyBackend(), this.logger, command, options);
  }

  getIdentityString(): string {
    return this.identity.toString();
  }

  getChannelId(): bigint {
    return this.backend?.channelId() ?? 0n;
  }

  /** False in a moderated channel without talk power. The server drops our voice there without an answer. */
  canSpeak(): boolean {
    return this.backend?.canTalk() ?? true;
  }

  /** False once the server told us we may not write there. The server still decides in the end. */
  canSendText(scope: "channel" | "server"): boolean {
    return this.backend?.canSendText(scope) ?? true;
  }

  permissions(): PermissionEntry[] {
    return this.backend?.permissions() ?? [];
  }

  permissionName(id: number): string | undefined {
    return this.backend?.permissionName(id);
  }

  isConnected(): boolean {
    return this.connected;
  }

  private readyBackend(): TSBackend {
    if (!this.backend || !this.connected) throw new Error("TeamSpeak session is not ready");
    return this.backend;
  }

  private muteTarget(backend: TSBackend) {
    return { execCommand: (command: string) => backend.command(command, undefined, "background") };
  }

  private releaseAcceleration(): void {
    this.accelerationClient?.close();
    this.accelerationClient = null;
  }

  /** Drops backend and tunnel so the next connect() builds fresh ones. */
  private async retireTransport(): Promise<void> {
    const backend = this.backend;
    this.backend = null;
    this.connected = false;
    this.clientId = 0;
    this.releaseAcceleration();
    this.logger.warn("Acceleration tunnel closed on its own, rebuilding");
    await backend?.disconnect().catch(() => undefined);
  }

  async disconnect(): Promise<void> {
    this.connectGeneration++;
    this.inputMute.reset();
    this.outputMute.reset();
    this.connected = false;
    const backend = this.backend;
    try {
      if (backend) await backend.disconnect();
    } finally {
      this.releaseAcceleration();
      this.backend = null;
      this.clientId = 0;
    }
  }
}
