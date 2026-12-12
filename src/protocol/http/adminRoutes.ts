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
