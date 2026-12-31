import type { IncomingMessage } from "node:http";
import type { WebSocket } from "ws";
import { leaseKey, type IdentityLeaseStore, type TSClient, type TSClientOptions } from "../../teamspeak/index.js";
import type { Logger as LoggerType } from "../../../infra/logging/logger.js";
import { formatTSTarget } from "../../../shared/teamSpeakTarget.js";
import type { JoinTicketPayload } from "../../join/index.js";
import type { ConfiguredAccelerationRelay } from "../../relay/index.js";
import type { ScreenShareHub } from "../../screenShare/index.js";
import type { WebRtcAudioOptions } from "../../../config/webrtcAudioOptions.js";
import type { TsClientVersion } from "../../../config/env.js";
import type { VoiceSessionManager, VoiceSession, SessionCleanup, SessionTeardownReason } from "../session/voiceSessionManager.js";
import type { VoiceConnection, WebClientEntry } from "../voiceTypes.js";
import { createUplinkOpusEncoder } from "../audio/opusEncoder.js";
import type { SessionRecorder } from "../session/voiceSessionRecorder.js";
import type { VoiceDirectoryDeps } from "../directory/voiceDirectory.js";
import { connectTS } from "../session/voiceConnection.js";
import { announceConnecting } from "../session/announceConnecting.js";
import type { LinkPreviewService } from "../../linkPreview/index.js";
import { GATEWAY_CLOSE, type ScreenShareIceServer, type ScreenShareMessage, type SendFrame } from "../../../protocol/index.js";
import { readJoinRequest, type JoinRequest } from "./voiceAdmissionRequest.js";
import { createClient } from "./voiceAdmissionClient.js";
import { buildConnection } from "./voiceAdmissionEntry.js";
import { registerListeners } from "./voiceAdmissionListeners.js";

export interface ConnectionHooks {
  teardown(entryId: string, reason: SessionTeardownReason): Promise<void>;
  getWebRtcOptions(): WebRtcAudioOptions | undefined;
  handleScreenShareMessage(entry: WebClientEntry, message: ScreenShareMessage, send: SendFrame): void;
  getScreenShareIceServers(): ScreenShareIceServer[];
  directorySyncTimeoutMs(): number;
  discoverExistingTSStreams(entry: WebClientEntry): Promise<void>;
  sessionRecorder?: SessionRecorder;
  linkPreviews?: LinkPreviewService;
}

export interface AdmissionDeps {
  logger: LoggerType;
  sessionManager: VoiceSessionManager;
  entries: Map<string, WebClientEntry>;
  identityLeases: IdentityLeaseStore;
  screenHub: ScreenShareHub;
  hooks: ConnectionHooks;
  directoryDeps: VoiceDirectoryDeps;
  createClient?: (options: TSClientOptions, logger: LoggerType) => TSClient;
  clientVersion?: TsClientVersion;
  trustProxy: boolean;
  resolveConnection(url: URL): JoinTicketPayload | null;
  getAccelerationOptions(relayId?: string): ConfiguredAccelerationRelay | undefined;
  teardown(entryId: string, reason: SessionTeardownReason): Promise<void>;
  cleanupEntry(entry: WebClientEntry, reason: SessionTeardownReason): Promise<void>;
}

/** Takes a session slot, or closes the socket and returns null when the gateway is full. */
function checkCapacity(deps: AdmissionDeps, ws: WebSocket, entryId: string, cleanup: SessionCleanup): VoiceSession | null {
  const session = deps.sessionManager.admit(entryId, cleanup);
  if (session) return session;
  deps.logger.warn({ max: deps.sessionManager.maxSessions }, "Max clients reached");
  deps.hooks.sessionRecorder?.capacityReached(deps.sessionManager.maxSessions);
  ws.close(GATEWAY_CLOSE.GATEWAY_FULL, "GATEWAY_FULL");
  return null;
}

/** The lease key of the identity, empty without one, or null when another session holds it. */
function leaseIdentity(deps: AdmissionDeps, ws: WebSocket, { entryId, connection }: JoinRequest): string | null {
  const { identity, target, nickname } = connection;
  if (!identity) return "";
  const key = leaseKey(target, identity);
  if (deps.identityLeases.acquire(key, entryId)) return key;
  deps.logger.warn({ entryId, nickname, target: formatTSTarget(target) }, "TeamSpeak identity already in use");
  void deps.sessionManager.teardown(entryId, "teamSpeak-connect-failed");
  ws.close(GATEWAY_CLOSE.IDENTITY_IN_USE, "IDENTITY_IN_USE");
  return null;
}

function announce(deps: AdmissionDeps, { connection, ...request }: JoinRequest): void {
  const { nickname, channel, target } = connection;
  announceConnecting(deps.logger, deps.hooks.sessionRecorder, { ...request, nickname, channel, target });
}

/** Creates the encoder and the listeners, then starts the TeamSpeak connection. */
function startSession(deps: AdmissionDeps, ctx: VoiceConnection): void {
  const entryId = ctx.entry.id;
  try {
    ctx.entry.uplink.opusEncoder = createUplinkOpusEncoder();
  } catch (error: unknown) {
    deps.logger.error({ err: error, entryId }, "Could not create Opus encoder");
    void deps.teardown(entryId, "teamSpeak-connect-failed");
    return;
  }

  registerListeners(ctx, deps);

  try {
    ctx.session.transition("connecting");
    ctx.session.transition("authenticating");
  } catch (error: unknown) {
    ctx.logger.error({ err: error, entryId }, "Session state initialization failed");
    void deps.teardown(entryId, "protocol-error");
    return;
  }

  void connectTS(ctx, deps.hooks, false);
}

/** Resolves the join ticket, admits the session and wires one connection, or closes the socket. */
export function admitConnection(deps: AdmissionDeps, ws: WebSocket, req: IncomingMessage): void {
  const request = readJoinRequest(deps, ws, req);
  if (!request) return;

  let admitted: VoiceConnection | null = null;
  const session = checkCapacity(deps, ws, request.entryId, async (reason) => {
    // No context yet while the identity lease or client creation is still failing.
    if (!admitted) return;
    if (admitted.state.directoryTimer) clearTimeout(admitted.state.directoryTimer);
    admitted.state.directoryTimer = null;
    await deps.cleanupEntry(admitted.entry, reason);
  });
  if (!session) return;

  const identityLeaseKey = leaseIdentity(deps, ws, request);
  if (identityLeaseKey === null) return;

  announce(deps, request);
  const tsClient = createClient(deps, ws, request, identityLeaseKey);
  if (!tsClient) return;

  admitted = buildConnection(deps.logger, { request, session, ws, tsClient, identityLeaseKey });
  deps.entries.set(request.entryId, admitted.entry);
  startSession(deps, admitted);
}
