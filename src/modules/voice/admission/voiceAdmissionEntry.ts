import type { WebSocket } from "ws";
import { DirectorySynchronizer, type TSClient } from "../../teamspeak/index.js";
import type { Logger } from "../../../infra/logging/logger.js";
import { formatTSTarget } from "../../../shared/teamSpeakTarget.js";
import { LinkPreviewBudget } from "../../linkPreview/index.js";
import type { VoiceSession } from "../session/voiceSessionManager.js";
import type { VoiceConnection, WebClientEntry } from "../voiceTypes.js";
import { createAudioFlowStats } from "../audio/audioStats.js";
import { createWhisperState } from "../whisper.js";
import type { JoinRequest } from "./voiceAdmissionRequest.js";
import { sendFrame } from "./sendFrame.js";

export interface SessionParts {
  request: JoinRequest;
  session: VoiceSession;
  ws: WebSocket;
  tsClient: TSClient;
  /** Empty when the browser brought no identity. */
  identityLeaseKey: string;
}

function relayFields({ acceleration }: JoinRequest): Pick<WebClientEntry, "accelerationRelay" | "acceleration"> {
  if (!acceleration) return {};
  const target = formatTSTarget({ host: acceleration.relayHost, port: acceleration.relayPort });
  return { accelerationRelay: { name: acceleration.name, target }, acceleration };
}

function buildEntry({ request, session, ws, tsClient, identityLeaseKey }: SessionParts): WebClientEntry {
  const { entryId, connection, clientIp, webrtcPublicHost } = request;
  return {
    id: entryId,
    session,
    tsClient,
    ws,
    nickname: connection.nickname,
    rememberIdentity: connection.rememberIdentity === true,
    clientIp,
    target: connection.target,
    ...relayFields(request),
    ...(identityLeaseKey ? { identityLeaseKey } : {}),
    ...(webrtcPublicHost ? { webrtcPublicHost } : {}),
    channelTree: [],
    members: new Map(),
    icons: { avatars: new Map(), groups: new Map(), groupRequests: new Set() },
    groupsSent: { serverGroups: "", channelGroups: "" },
    eventLog: [],
    uplink: { opusEncoder: null, opusEncoderWarnedAt: 0, invalidFrameWarnedAt: 0 },
    whisper: createWhisperState(),
    permissions: { canSpeak: true, canWriteChannel: true, canWriteServer: true, sent: "" },
    selfActivityAt: 0,
    isAlive: true,
    reconnectTimer: null,
    audio: createAudioFlowStats(),
    webrtc: null,
    lastLatencyProbeAt: 0,
    linkPreviewBudget: new LinkPreviewBudget(),
    screenPeerId: entryId,
  };
}

/** Builds the entry of a session and the context its handlers share. */
export function buildConnection(logger: Logger, parts: SessionParts): VoiceConnection {
  const { session, ws, tsClient } = parts;
  const { connection } = parts.request;
  const entry = buildEntry(parts);
  const directory = new DirectorySynchronizer();
  entry.clientChannelId = (clientId) => directory.getClientChannelId(clientId);
  entry.clientDatabaseId = (clientId) => directory.getClientDatabaseId(clientId);
  return {
    entry,
    session,
    ws,
    tsClient,
    logger,
    channelName: connection.channel,
    serverPassword: connection.serverPassword,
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
}
