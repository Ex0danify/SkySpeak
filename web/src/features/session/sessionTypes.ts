import type { ChatScope, ClientCommandPayloads, ClientCommandType, WireChannel, WireMember } from "@protocol";
import type { MaybeLocalizedText } from "@/shared/i18n/localizedText";

export type {
  ChannelDetails,
  ChannelGroup,
  ChannelSettings,
  ChannelType,
  LinkPreviewData,
  LinkPreviewImage,
  PermissionEntry,
  ServerEvent,
  ServerEventKind,
  ServerGroup,
  WebRtcMessage,
} from "@protocol";

/** Sends a command without waiting for its answer. */
export type SendCommand = <K extends ClientCommandType>(type: K, payload: ClientCommandPayloads[K]) => void;
/** Sends a command and settles once the gateway completes it, rejects on its refusal or a timeout. */
export type RequestCommand = <K extends ClientCommandType>(type: K, payload: ClientCommandPayloads[K]) => Promise<void>;

export interface VoiceState {
  connected: boolean;
  connecting: boolean;
  reconnecting: boolean;
  reconnectAttempt: number;
  reconnectFailed: boolean;
  tsClientId: number;
  /** Rendered at the edge with `resolveText`, so a language switch re-renders it. */
  error: MaybeLocalizedText;
  errorCode: string;
  /** The identity security level the server asked for when it refused the last join as too low, 0 when it named none. */
  requiredIdentityLevel: number;
  /** A gateway error that answers no request. Replaced on every one so a watcher sees repeats of the same code too. */
  unattributedError: { code: string; text: MaybeLocalizedText } | null;
  /**
   * Non-fatal audio diagnostics. Unlike error/errorCode they never take over the connect form, they explain a degraded
   * microphone or playback path while the voice room stays joined and usable.
   */
  microphoneError: MaybeLocalizedText;
  microphoneErrorCode: string;
  channelSwitchedChannelId: string;
}

/** A condition of the room that stays true until it is fixed, shown by the room notice banner. */
export interface RoomNotice {
  /** Stable identifier, a notice with the same code is replaced instead of stacked. */
  code: string;
  text: MaybeLocalizedText;
  title: MaybeLocalizedText;
  variant: "info" | "warning" | "danger";
  /** A notice replaces the others of its group, the audio diagnostics are one line that reflects the latest. */
  group?: string;
}

/** The store's member: the gateway's description, plus `isSelf` from `memberEnter`. Looser than the wire, so the view and
 *  tests can build one without every field the gateway always sends. */
export interface ChannelMember extends Omit<WireMember, "uid"> {
  uid?: string;
  isSelf?: boolean;
}

/** The store's channel, looser than the wire like `ChannelMember`. */
export interface ChannelInfo extends Omit<WireChannel, "order" | "description" | "members"> {
  order?: string;
  description?: string;
  members?: ChannelMember[];
}

/** What a channel is created with or changed to. A key that is absent is left as it is. */
/** Who gave or took one of our own groups. It comes ahead of the member update that shows the change and is used up by it. */
export interface GroupNotice {
  kind: "server" | "channel";
  groupId: number;
  /** A channel group is always a set, the default group coming back included. */
  assigned: boolean;
  /** 0 and no name when the server did it itself. */
  invokerId: number;
  invokerName: string;
  /** `Date.now()` at arrival, a notice that no change claimed lapses. */
  at: number;
}

export interface ChatMessage {
  id: string;
  scope: ChatScope | "system";
  targetId?: string;
  conversationId?: string;
  senderId?: number;
  senderUid?: string;
  invokerName: string;
  message: string;
  timestamp: number;
  isSelf?: boolean;
  /** Your own message until the gateway confirmed it, or after it refused (`denied` when TeamSpeak lacked the permission) or timed out. Absent for a delivered or received one. */
  status?: "pending" | "failed" | "denied";
  /** On a private message of your own: the recipient's nickname when it was sent, to name the chat after they have left. */
  peerName?: string;
}

export interface LatencyProbeResult {
  browserRttMs: number;
  teamSpeakLatencyMs: number | null;
  teamSpeakReachable: boolean;
  teamSpeakErrorCode?: string;
}
