import { WebSocket } from "ws";
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import {
  DirectorySynchronizer,
  identityFromString,
  TSClient,
  type IdentityLeaseStore,
  type TSClientOptions,
  type TSVoiceData,
  type TSRawNotification,
} from "../teamspeak/index.js";
import type { Logger as LoggerType } from "../../shared/logger.js";
import { formatTeamSpeakTarget, teamSpeakTargetKey } from "../../shared/teamSpeakTarget.js";
import type { JoinTicketPayload } from "../join/index.js";
import type { ConfiguredAccelerationRelay } from "../relay/index.js";
import { handleRawScreenNotification, type ScreenShareHub } from "../screenShare/index.js";
import type { WebRtcAudioOptions } from "../../config/webrtcConfig.js";
import type { TsClientVersion } from "../../config/env.js";
import type { SessionManager, SessionTeardownReason } from "./session/voiceSessionManager.js";
import type { VoiceConnection, WebClientEntry } from "./voiceTypes.js";
import { createAudioFlowStats } from "./audio/audioStats.js";
import { handleVoiceData } from "./audio/audioDownlink.js";
import { handleUplinkFrame } from "./audio/audioUplink.js";
import { createUplinkOpusEncoder } from "./audio/opusEncoder.js";
import type { SessionRecorder } from "./session/voiceSessionRecorder.js";
import { registerVoiceDirectory, type VoiceDirectoryDeps } from "./directory/voiceDirectory.js";
import { connectTeamSpeak, registerVoiceConnection } from "./session/voiceConnection.js";
import { registerVoiceChat } from "./messages/voiceChat.js";
import { resolveClientIp } from "../../shared/http/clientIp.js";
import { sendProtocolError } from "./session/voiceFailures.js";
import { AUDIO_RATE_LIMIT_CLOSE_REASON, VoiceRateLimits } from "./session/voiceRateLimits.js";
import { readUserAgent, resolveWebRtcPublicHost } from "./session/voiceRequestInfo.js";
import { routeTextFrame } from "./messages/voiceMessageRouter.js";
import { LinkPreviewBudget, type LinkPreviewService } from "../linkPreview/index.js";
import {
  GATEWAY_CLOSE,
  PROTOCOL_VERSION,
  type ScreenShareIceServer,
  type ScreenShareMessage,
  type SendFrame,
  type ServerFrame,
} from "../../protocol/index.js";

export interface ConnectionHooks {
  teardown(entryId: string, reason: SessionTeardownReason): Promise<void>;
  getWebRtcOptions(): WebRtcAudioOptions | undefined;
  handleScreenShareMessage(entry: WebClientEntry, message: ScreenShareMessage, send: SendFrame): void;
  getScreenShareIceServers(): ScreenShareIceServer[];
  directorySyncTimeoutMs(): number;
  discoverExistingTeamSpeakStreams(entry: WebClientEntry): Promise<void>;
  sessionRecorder?: SessionRecorder;
  linkPreviews?: LinkPreviewService;
}

export interface AdmissionDeps {
  logger: LoggerType;
  sessionManager: SessionManager;
  entries: Map<string, WebClientEntry>;
  identityLeases: IdentityLeaseStore;
  screenHub: ScreenShareHub;
  hooks: ConnectionHooks;
  directoryDeps: VoiceDirectoryDeps;
  createClient?: (options: TSClientOptions, logger: LoggerType) => TSClient;
  clientVersion?: TsClientVersion;
  resolveConnection(url: URL): JoinTicketPayload | null;
  getAccelerationOptions(relayId?: string): ConfiguredAccelerationRelay | undefined;
  teardown(entryId: string, reason: SessionTeardownReason): Promise<void>;
  cleanupEntry(entry: WebClientEntry, reason: SessionTeardownReason): Promise<void>;
}

function sendFrame(ws: WebSocket, frame: ServerFrame): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
}

/** Resolves the join ticket, admits the session and wires one connection, or closes the socket. */
export function admitConnection(deps: AdmissionDeps, ws: WebSocket, req: IncomingMessage): void {
  const url = new URL(req.url ?? "/", `https://${req.headers.host ?? "localhost"}`);
  // Before the ticket is spent and before TeamSpeak sees a client that would leave again on reload.
  if (url.searchParams.get("protocol") !== PROTOCOL_VERSION) {
    ws.close(GATEWAY_CLOSE.PROTOCOL_MISMATCH, "PROTOCOL_MISMATCH");
    return;
  }
  const connection = deps.resolveConnection(url);
  if (!connection) {
    ws.close(GATEWAY_CLOSE.JOIN_TICKET_REQUIRED, "JOIN_TICKET_REQUIRED");
    return;
  }

  const { target, serverPassword, nickname } = connection;
  const channelName = connection.channel;
  const acceleration = connection.accelerated ? deps.getAccelerationOptions(connection.accelerationRelayId) : undefined;
  if (connection.accelerated && !acceleration) {
    ws.close(GATEWAY_CLOSE.ACCELERATION_UNAVAILABLE, "ACCELERATION_UNAVAILABLE");
    return;
  }
  const clientIp = resolveClientIp(req);
  const webrtcPublicHost = resolveWebRtcPublicHost(req);
  const userAgent = readUserAgent(req);
  let identity;
  try {
    identity = connection.identity ? identityFromString(connection.identity) : undefined;
  } catch {
    // Structured failure before the close so the browser can tell a bad remembered identity from a real failure.
    sendFrame(ws, { type: "connectionFailed", code: "IDENTITY_INVALID", detail: "Invalid identity" });
    ws.close(GATEWAY_CLOSE.CONNECT_FAILED, "IDENTITY_INVALID");
    return;
  }
  const entryId = `w-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  let admitted: VoiceConnection | null = null;
  const session = deps.sessionManager.admit(entryId, async (reason) => {
    // No context yet while the identity lease or client creation is still failing.
    if (!admitted) return;
    if (admitted.state.directoryTimer) clearTimeout(admitted.state.directoryTimer);
    admitted.state.directoryTimer = null;
    await deps.cleanupEntry(admitted.entry, reason);
  });
  if (!session) {
    deps.logger.warn({ max: deps.sessionManager.maxSessions }, "Max clients reached");
    deps.hooks.sessionRecorder?.capacityReached(deps.sessionManager.maxSessions);
    ws.close(GATEWAY_CLOSE.GATEWAY_FULL, "GATEWAY_FULL");
    return;
  }

  const identityLeaseKey = identity ? `${teamSpeakTargetKey(target)}:${identity.toString()}` : "";
  if (identityLeaseKey && !deps.identityLeases.acquire(identityLeaseKey, entryId)) {
    deps.logger.warn({ entryId, nickname, target: formatTeamSpeakTarget(target) }, "TeamSpeak identity already in use");
    void deps.sessionManager.teardown(entryId, "teamSpeak-connect-failed");
    ws.close(GATEWAY_CLOSE.IDENTITY_IN_USE, "IDENTITY_IN_USE");
    return;
  }

  deps.logger.info(
    {
      entryId,
      nickname,
      clientIp,
      channel: channelName,
      target: formatTeamSpeakTarget(target),
      ...(acceleration
        ? {
            relayName: acceleration.name,
            relayTarget: formatTeamSpeakTarget({ host: acceleration.relayHost, port: acceleration.relayPort }),
          }
        : {}),
    },
    "WebClient connecting",
  );
  deps.hooks.sessionRecorder?.started({
    id: entryId,
    nickname,
    clientIp,
    target: formatTeamSpeakTarget(target),
    ...(userAgent ? { userAgent } : {}),
    ...(acceleration
      ? {
          relay: { name: acceleration.name, target: formatTeamSpeakTarget({ host: acceleration.relayHost, port: acceleration.relayPort }) },
        }
      : {}),
  });
  let tsClient: TSClient;
  try {
    const clientOptions: TSClientOptions = {
      target,
      nickname,
      serverPassword,
      defaultChannel: channelName,
      identity,
      ...(acceleration ? { acceleration } : {}),
      ...(deps.clientVersion ? { clientVersion: deps.clientVersion } : {}),
    };
    tsClient = deps.createClient ? deps.createClient(clientOptions, deps.logger) : new TSClient(clientOptions, deps.logger);
  } catch (error: unknown) {
    if (identityLeaseKey) deps.identityLeases.release(identityLeaseKey, entryId);
    deps.logger.error({ err: error, entryId }, "Could not create TeamSpeak client");
    // No cleanup runs for a session that never got a context, so its record is closed here.
    deps.hooks.sessionRecorder?.ended(entryId, {
      reason: "teamSpeak-connect-failed",
      failureCode: "TEAM_SPEAK_CLIENT_UNAVAILABLE",
      durationSeconds: 0,
      audio: null,
    });
    void deps.sessionManager.teardown(entryId, "teamSpeak-connect-failed");
    sendFrame(ws, { type: "connectionFailed", code: "TEAM_SPEAK_CLIENT_UNAVAILABLE", detail: "TeamSpeak client unavailable" });
    ws.close(GATEWAY_CLOSE.CONNECT_FAILED, "TEAM_SPEAK_CLIENT_UNAVAILABLE");
    return;
  }
  const entry: WebClientEntry = {
    id: entryId,
    session,
    tsClient,
    ws,
    nickname,
    rememberIdentity: connection.rememberIdentity === true,
    clientIp,
    target,
    ...(acceleration
      ? {
          accelerationRelay: {
            name: acceleration.name,
            target: formatTeamSpeakTarget({ host: acceleration.relayHost, port: acceleration.relayPort }),
          },
        }
      : {}),
    ...(acceleration ? { acceleration } : {}),
    ...(identityLeaseKey ? { identityLeaseKey } : {}),
    ...(webrtcPublicHost ? { webrtcPublicHost } : {}),
    channelTree: [],
    members: new Map(),
    avatarCache: new Map(),
    groupIconCache: new Map(),
    groupIconRequests: new Set(),
    groupsSent: { serverGroups: "", channelGroups: "" },
    eventLog: [],
    opusEncoder: null,
    opusEncoderWarnedAt: 0,
    invalidFrameWarnedAt: 0,
    whisperTargetIds: new Set(),
    whisperActive: false,
    canSpeak: true,
    canWriteChannel: true,
    canWriteServer: true,
    permissionsSent: "",
    selfActivityAt: 0,
    isAlive: true,
    reconnectTimer: null,
    audio: createAudioFlowStats(),
    webrtc: null,
    lastLatencyProbeAt: 0,
    linkPreviewBudget: new LinkPreviewBudget(),
    screenPeerId: entryId,
  };
  const directory = new DirectorySynchronizer();
  entry.clientChannelId = (clientId) => directory.getClientChannelId(clientId);
  entry.clientDatabaseId = (clientId) => directory.getClientDatabaseId(clientId);
  const ctx: VoiceConnection = {
    entry,
    session,
    ws,
    tsClient,
    logger: deps.logger,
    channelName,
    serverPassword,
    ...(connection.reportPasswordOutcome ? { reportPasswordOutcome: connection.reportPasswordOutcome } : {}),
    directory,
    avatarRequests: new Set<string>(),
    send: (frame) => sendFrame(ws, frame),
    state: {
      tsReady: false,
      selfId: 0,
      selfChannelId: 0n,
      initialStateSent: false,
      audioReady: true,
      realtimeReady: false,
      hasConnectedOnce: false,
      pendingKickReason: null,
      reconnectStartedAt: 0,
      reconnectAttempt: 0,
      directoryTimer: null,
      avatarRefreshTimer: null,
      avatarRefreshRunning: false,
    },
  };
  admitted = ctx;
  deps.entries.set(entryId, ctx.entry);
  try {
    ctx.entry.opusEncoder = createUplinkOpusEncoder();
  } catch (error: unknown) {
    deps.logger.error({ err: error, entryId }, "Could not create Opus encoder");
    void deps.teardown(entryId, "teamSpeak-connect-failed");
    return;
  }

  // Register every directory listener before connect().
  ctx.state.realtimeReady = true;
  registerVoiceDirectory(ctx, deps.directoryDeps);

  ctx.tsClient.on("rawNotification", (notification: TSRawNotification) => {
    handleRawScreenNotification(deps.screenHub, ctx.entry, notification);
  });

  ctx.tsClient.on("voiceData", (data: TSVoiceData) => handleVoiceData(ctx, data));

  registerVoiceChat(ctx);

  registerVoiceConnection(ctx, deps.hooks);

  ctx.ws.on("pong", () => {
    ctx.entry.isAlive = true;
  });
  const limits = new VoiceRateLimits();
  ctx.ws.on("message", (data: Buffer | string, isBinary: boolean) => {
    if (isBinary) {
      const verdict = limits.audioFrame();
      if (verdict === "accept") handleUplinkFrame(ctx, data);
      else {
        ctx.entry.audio.ingressDroppedFrames++;
        if (verdict === "close") ctx.ws.close(GATEWAY_CLOSE.POLICY_VIOLATION, AUDIO_RATE_LIMIT_CLOSE_REASON);
      }
      return;
    }

    const text = limits.textFrame();
    if (!text.allowed) {
      if (text.reply) sendProtocolError(ctx.send, "FLOOD_PROTECTION", "Too many messages, slow down");
      return;
    }
    routeTextFrame(ctx, data, deps.hooks);
  });

  ctx.ws.on("close", () => {
    ctx.logger.info({ entryId }, "WebSocket closed");
    void deps.teardown(entryId, "websocket-close");
  });

  ctx.ws.on("error", (error) => {
    ctx.logger.error({ err: error, entryId }, "WebSocket error");
    void deps.teardown(entryId, "websocket-error");
  });

  try {
    ctx.session.transition("connecting");
    ctx.session.transition("authenticating");
  } catch (error: unknown) {
    ctx.logger.error({ err: error instanceof Error ? error.message : String(error), entryId }, "Session state initialization failed");
    void deps.teardown(entryId, "protocol-error");
    return;
  }

  void connectTeamSpeak(ctx, deps.hooks, false);
}
