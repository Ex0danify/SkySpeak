/** A refused admin request. The codes are open text for now, the console has a text for the ones it expects. */
export interface AdminRefusal {
  ok: false;
  code: string;
  /** How long a rate limited sign-in waits. */
  retryAfterMs?: number;
}

/** The answer of an admin action that reports nothing but success. */
export type AdminDone = { ok: true } | AdminRefusal;

/** `GET /api/admin/status`. */
export interface AdminStatus {
  initialized: boolean;
}

/** `GET /api/admin/session`. The token and its end come with a session only. */
export interface AdminSessionState {
  initialized: boolean;
  authenticated: boolean;
  mustChangePassword: boolean;
  csrfToken?: string;
  expiresAt?: number;
}

/** `POST /api/admin/login`. */
export interface AdminLoginRequest {
  username: string;
  password: string;
}

export interface AdminLoginResult {
  ok: true;
  csrfToken: string;
  expiresAt: number;
  mustChangePassword: boolean;
}

export type AdminLoginResponse = AdminLoginResult | AdminRefusal;

/** `POST /api/admin/change-password`. */
export interface AdminPasswordChangeRequest {
  newPassword: string;
}

export type AdminPasswordChangeResponse = { ok: true; mustChangePassword: false } | AdminRefusal;

/** The ICE pair of a WebRTC audio path. */
export interface AdminIceInfo {
  state: string;
  localType: string | null;
  remoteType: string | null;
  protocol: string | null;
  rttMs: number | null;
  connectMs: number | null;
}

/** The audio counters of a live session, from the browser to TeamSpeak and back. Times are epoch milliseconds. */
export interface AdminAudioFlow {
  ingressFrames: number;
  ingressDroppedFrames: number;
  ingressFirstAt: number | null;
  ingressLastAt: number | null;
  ingressMaxGapMs: number;
  tsSendFrames: number;
  tsSendErrors: number;
  tsSendFirstAt: number | null;
  tsSendLastAt: number | null;
  tsSendMaxGapMs: number;
  tsEncodeMaxMs: number;
  tsReceiveFrames: number;
  tsReceiveFirstAt: number | null;
  tsReceiveLastAt: number | null;
  tsReceiveMaxGapMs: number;
  egressFrames: number;
  egressDroppedFrames: number;
  egressFirstAt: number | null;
  egressLastAt: number | null;
  egressMaxGapMs: number;
  egressSentFirstAt: number | null;
  egressSentLastAt: number | null;
  egressSentMaxGapMs: number;
  egressPeakBufferedBytes: number;
  egressFramesByClient: Record<string, number>;
  webrtcIngressRtpFrames: number;
  webrtcIngressRtpFirstAt: number | null;
  webrtcIngressRtpLastAt: number | null;
  webrtcIngressRtpMaxGapMs: number;
  webrtcEgressRtpFrames: number;
  webrtcEgressRtpFirstAt: number | null;
  webrtcEgressRtpLastAt: number | null;
  webrtcEgressRtpMaxGapMs: number;
  webrtcQueuePeakFrames: number;
  webrtcQueueDroppedFrames: number;
  webrtcQueueUnderrunTicks: number;
  webrtcPacerLateTicks: number;
  webrtcQueueCurrentFrames: number;
  webrtcIngressQuietFrames: number;
  webrtcIngressDecodeErrors: number;
  webrtcDownlinkDecodedFrames: number;
  webrtcDownlinkDecodeErrors: number;
  webrtcDownlinkShortFrames: number;
  webrtcIce: AdminIceInfo | null;
}

/** A voice session that is open right now. */
export interface AdminLiveSession {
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

/** `GET /api/admin/sessions`. */
export interface AdminLiveSessions {
  sessions: AdminLiveSession[];
}

export type SecretAction = "keep" | "replace" | "remove";

/** A configured TeamSpeak server. Its password never leaves the gateway. */
export interface AdminServer {
  id: string;
  name: string;
  target: string;
  hasPassword: boolean;
  lastTestAt: string | null;
  lastTestLatencyMs: number | null;
  lastTestError: string | null;
}

/** `GET /api/admin/servers`, and the answer of a reorder or a removal. */
export interface AdminServers {
  servers: AdminServer[];
}

export type AdminServersSaved = { ok: true } & AdminServers;

/** `POST /api/admin/servers` and `PUT /api/admin/servers/:id`. */
export interface AdminServerRequest {
  name: string;
  target: string;
  serverPassword?: string;
  passwordAction?: SecretAction;
}

export type AdminServerSaved = { ok: true; server: AdminServer } & AdminServers;

/** `PUT /api/admin/servers/order`: every id, in the new order. */
export interface AdminServerOrderRequest {
  ids: string[];
}

/** `POST /api/admin/server/test` tests an address that need not be saved yet. */
export interface AdminConnectionTestRequest {
  target: string;
}

/** A ping of the host from the gateway machine. A host that drops ICMP can fail it while the server is fine. */
export interface AdminHostPing {
  ok: boolean;
  latencyMs: number | null;
  packetLossPercent: number;
  attempts: number;
  successfulAttempts: number;
  errorCode?: string;
}

/** The answer of a connection test, also `POST /api/admin/servers/:id/test`. */
export interface AdminConnectionTest {
  ok: boolean;
  /** Round trip of the handshake packet, null when nothing answered. */
  latencyMs: number | null;
  errorCode?: string;
  hostPing: AdminHostPing;
}

/** An acceleration relay. Its token never leaves the gateway. */
export interface AdminRelayNode {
  id: string;
  name: string;
  enabled: boolean;
  target: string;
  hasToken: boolean;
}

/** `GET /api/admin/server`, the settings of the gateway and web pages. */
export interface AdminSettings {
  servers: AdminServer[];
  accessMode: "fixed" | "open";
  siteName: string;
  /** The stored texts only, `welcomeDefaults` holds what a language without one shows. */
  welcomeTexts: Record<string, string>;
  privacyNoticeUrl: string;
  welcomeDefaults: Record<string, string>;
  webRtcEnabled: boolean;
  webRtcUdpStart: number;
  webRtcUdpEnd: number;
  identityMintMaxLevel: number;
  identityMintConcurrency: number;
  identityMintQueueDepth: number;
  eventLogRetentionDays: number;
  eventLogMaxRows: number;
  connectionRetentionDays: number;
  connectionMaxRows: number;
  logRetentionDays: number;
  linkPreviewImageKib: number;
  linkPreviewClickImageKib: number;
  linkPreviewSvgKib: number;
  linkPreviewCacheKib: number;
  relayNodes: AdminRelayNode[];
  updatedAt: string;
}

/** A relay node in a settings save. A new one has no id yet. */
export interface AdminRelayNodeRequest {
  id?: string;
  name: string;
  target: string;
  enabled: boolean;
  token?: string;
  tokenAction: SecretAction;
}

/** `PUT /api/admin/server`: always the whole settings. */
export interface AdminSettingsRequest {
  accessMode: "fixed" | "open";
  siteName: string;
  welcomeTexts: Record<string, string>;
  privacyNoticeUrl: string;
  webRtcEnabled: boolean;
  webRtcUdpStart: number;
  webRtcUdpEnd: number;
  identityMintMaxLevel: number;
  identityMintConcurrency: number;
  identityMintQueueDepth: number;
  eventLogRetentionDays: number;
  eventLogMaxRows: number;
  connectionRetentionDays: number;
  connectionMaxRows: number;
  logRetentionDays: number;
  linkPreviewImageKib: number;
  linkPreviewClickImageKib: number;
  linkPreviewSvgKib: number;
  linkPreviewCacheKib: number;
  relayNodes: AdminRelayNodeRequest[];
}

export interface AdminSettingsSaved {
  ok: true;
  settings: AdminSettings;
}

export type AdminInviteStatus = "active" | "expired" | "exhausted" | "revoked";

/** A managed invite link. Its token is shown once, when it is created. */
export interface AdminInvite {
  id: string;
  serverId: string;
  target: string;
  channel: string;
  expiresAt: string;
  /** 0 means no limit. */
  maxUses: number;
  useCount: number;
  createdAt: string;
  revokedAt: string | null;
  status: AdminInviteStatus;
}

/** `GET /api/admin/invites?limit=&offset=&status=`, one page and the count of all that match. */
export interface AdminInvites {
  invites: AdminInvite[];
  total: number;
}

/** `POST /api/admin/invites`. Left out, the channel is the server's default, the link lasts an hour and has no use limit. */
export interface AdminInviteRequest {
  serverId: string;
  channel?: string;
  expiresInHours?: number;
  maxUses?: number;
}

export interface AdminInviteCreated {
  ok: true;
  invite: AdminInvite;
  token: string;
}
