import type { ServerEvent } from "./chatFrames.js";
import type {
  BridgeConnectionFailureCode,
  ClientConnectionFailureCode,
  MessageCode,
  MessageParams,
  TeamSpeakPingErrorCode,
} from "./protocolCodes.js";
import type { WireMember } from "./rosterFrames.js";
import type { ScreenShareIceServer } from "./screenShareFrames.js";

/** The session's lifecycle, and the answers to commands that have no frame of their own. */
export type ConnectionFrame =
  | {
      type: "connected";
      tsClientId: number;
      serverName: string;
      members: WireMember[];
      serverEventLog: ServerEvent[];
      whisperTargetIds: number[];
      whisperActive: boolean;
      canSpeak: boolean;
      canWriteChannel: boolean;
      canWriteServer: boolean;
      webrtcAvailable: boolean;
      screenShareIceServers: ScreenShareIceServer[];
      accelerated: boolean;
      identity?: string;
    }
  | { type: "disconnected"; recoverable: boolean }
  | { type: "reconnecting"; attempt: number; delayMs: number }
  | { type: "reconnected" }
  | { type: "reconnectFailed"; code: ClientConnectionFailureCode; detail?: string }
  | {
      type: "connectionFailed";
      code: ClientConnectionFailureCode | BridgeConnectionFailureCode;
      detail?: string;
      banSeconds?: number;
      requiredLevel?: number;
    }
  | { type: "commandCompleted"; requestId: string }
  | { type: "identity"; requestId?: string; identity: string }
  | { type: "error"; requestId?: string; error: { code: MessageCode; message: string; recoverable: boolean; params?: MessageParams } }
  | {
      type: "latencyPong";
      sequence: string;
      teamSpeakLatencyMs: number | null;
      teamSpeakReachable: boolean;
      teamSpeakErrorCode: TeamSpeakPingErrorCode | null;
    };
