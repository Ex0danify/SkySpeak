import type { WebSocket } from "ws";
import type { DirectorySynchronizer, GatewayError, TSClient } from "../teamspeak/index.js";
import type { Logger } from "../../infra/logging/logger.js";
import type { TSTarget } from "../../shared/teamSpeakTarget.js";
import type { SendFrame, ServerEvent, WireChannel } from "../../protocol/index.js";
import type { AdminAudioFlow } from "../../protocol/http/index.js";
import type { AccelerationRelayOptions } from "../relay/index.js";
import type { LinkPreviewBudget } from "../linkPreview/index.js";
import type { FlowTimes } from "./flowTimes.js";
import type { VoiceSession } from "./session/voiceSessionManager.js";
import type { WebRtcAudioSession } from "./webrtc/webrtcAudioSession.js";
import type { OpusCodec } from "./voiceOpus.js";

export interface AdminSessionSummary {
  id: string;
  nickname: string;
  target: string;
  clientIp: string;
  /** The acceleration relay the session goes through, null for a direct one. */
  relayName: string | null;
  relayTarget: string | null;
  state: string;
  createdAt: string;
  ageSeconds: number;
  tsClientId: number | null;
  channelId: string | null;
  memberCount: number;
  audio: AdminAudioFlow;
}

type LiveFlow = "ingress" | "tsSend" | "tsReceive" | "egress" | "egressSent";
export type FlowTimeField = `${LiveFlow}${"FirstAt" | "LastAt" | "MaxGapMs"}`;

/** The audio counters of a session while they are collected. A snapshot turns them into the admin's flat fields. */
export interface LiveAudioStats extends Omit<AdminAudioFlow, FlowTimeField> {
  flows: Record<LiveFlow, FlowTimes>;
}

export interface ChannelMember {
  id: number;
  nickname: string;
  uid: string;
  avatar?: string;
  away?: boolean;
  awayMessage?: string;
  inputMuted?: boolean;
  outputMuted?: boolean;
  channelCommander?: boolean;
  streaming?: boolean;
  /** Server group ids, in the order the client has them. */
  serverGroups?: number[];
  /** The client's channel group in its current channel. */
  channelGroupId?: number;
}

/** Who the visitor can whisper to, and whether the microphone goes there right now. */
export interface WhisperState {
  targetIds: Set<number>;
  active: boolean;
}

/** What the server lets this client do, as last told to the browser. */
export interface PermissionState {
  /** Whether the channel we are in lets our voice through, see `syncTalkState`. */
  canSpeak: boolean;
  /** Whether the server lets us write to the channel and to the server, see `syncChatState`. */
  canWriteChannel: boolean;
  canWriteServer: boolean;
  /** The permission list the browser got last, serialized, see `syncPermissions`. */
  sent: string;
}

/** What turning the browser's microphone frames into TeamSpeak packets needs to keep. */
export interface UplinkState {
  opusEncoder: OpusCodec | null;
  opusEncoderWarnedAt: number; // time of the last "Opus encoder unavailable" warning, used to rate-limit it
  invalidFrameWarnedAt: number; // time of the last INVALID_AUDIO_FRAME answer, used to rate-limit it
}

/** Pictures already loaded for this client, null for one that could not be loaded. */
export interface IconCache {
  /** By the unique id of the client. */
  avatars: Map<string, string | null>;
  /** Server group icons by icon id. */
  groups: Map<number, string | null>;
  groupRequests: Set<number>;
}

export interface WebClientEntry {
  id: string;
  session: VoiceSession;
  tsClient: TSClient;
  ws: WebSocket;
  nickname: string;
  rememberIdentity: boolean;
  clientIp: string;
  target: TSTarget;
  accelerationRelay?: { name: string; target: string };
  acceleration?: AccelerationRelayOptions;
  identityLeaseKey?: string;
  webrtcPublicHost?: string;
  channelTree: WireChannel[];
  members: Map<number, ChannelMember>;
  clientChannelId?(clientId: number): bigint | undefined;
  /** The database id the directory knows a client by, kept here because the browser never gets it. */
  clientDatabaseId?(clientId: number): bigint | undefined;
  icons: IconCache;
  /** The group lists the browser got last, serialized, see `syncGroups`. */
  groupsSent: { serverGroups: string; channelGroups: string };
  eventLog: ServerEvent[];
  uplink: UplinkState;
  whisper: WhisperState;
  permissions: PermissionState;
  selfActivityAt: number;
  isAlive: boolean;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  audio: LiveAudioStats;
  webrtc: WebRtcAudioSession | null;
  lastLatencyProbeAt: number;
  linkPreviewBudget: LinkPreviewBudget;
  connectionFailureCode?: string;
  connectionFailureDetail?: string;
  screenPeerId: string;
}

export interface VoiceConnectionState {
  tsReady: boolean;
  selfId: number;
  selfChannelId: bigint;
  initialStateSent: boolean;
  audioReady: boolean;
  realtimeReady: boolean;
  hasConnectedOnce: boolean;
  // Set when the server kicks or bans this client. Kick and transport drop can arrive in either
  // order, so the reason waits here for whichever handler runs second.
  pendingKickReason: GatewayError | null;
  reconnectStartedAt: number;
  reconnectAttempt: number;
  directoryTimer: NodeJS.Timeout | null;
  avatarRefreshTimer: ReturnType<typeof setTimeout> | null;
  avatarRefreshRunning: boolean;
}

/** Everything one connection's handlers share, created once the TS client exists. */
export interface VoiceConnection {
  entry: WebClientEntry;
  session: VoiceSession;
  ws: WebSocket;
  tsClient: TSClient;
  logger: Logger;
  channelName: string | undefined;
  serverPassword: string | undefined;
  /** Tells the join route whether the server accepted the password the visitor typed. */
  reportPasswordOutcome?: (accepted: boolean) => void;
  directory: DirectorySynchronizer;
  avatarRequests: Set<string>;
  send: SendFrame;
  state: VoiceConnectionState;
}
