import type { MessageParams, ScreenShareErrorCode } from "./protocolCodes.js";

export interface ScreenShareIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** WebRTC signalling relayed between screen share peers, in both directions. */
export type ScreenSharePeerSignal =
  | { kind: "offer" | "answer"; sdp: string }
  | { kind: "iceCandidate"; candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null }
  | { kind: "close" };

export interface ScreenShareViewerDescription {
  peerId: string;
  nickname: string;
  clientId?: number;
}

export interface ScreenShareStreamDescription {
  streamId: string;
  source: "browser" | "teamspeak";
  ownerPeerId: string;
  /** Matches a stream to the member card. */
  ownerClientId?: number;
  ownerNickname: string;
  name: string;
  /** Set when name is a default the gateway filled in, the browser renders its own text for it. */
  nameKind?: "teamspeakNative" | "ownerScreen";
  audio: boolean;
  createdAt: number;
  viewerCount: number;
  viewers: ScreenShareViewerDescription[];
}

export type ScreenShareStopReason =
  "owner-stopped" | "owner-disconnected" | "owner-moved-channel" | "source-stopped" | "source-moved-channel" | "source-left";

export type ScreenShareFrame =
  | { type: "screenShareList"; streams: ScreenShareStreamDescription[] }
  | { type: "screenShareStarted"; requestId?: string; stream: ScreenShareStreamDescription; owner: boolean }
  | {
      type: "screenShareJoined";
      requestId?: string;
      stream: ScreenShareStreamDescription;
      ownerPeerId: string;
      mode: "browser" | "teamspeak";
    }
  | { type: "screenShareStopped"; streamId: string; reason: ScreenShareStopReason }
  | { type: "screenShareLeft"; streamId: string }
  | { type: "screenShareCompleted"; requestId: string }
  | { type: "screenShareViewerCount"; streamId: string; viewerCount: number; viewers: ScreenShareViewerDescription[] }
  | { type: "screenShareViewerJoined"; streamId: string; viewerPeerId: string; viewerNickname: string }
  | { type: "screenShareNativeViewerJoined"; streamId: string; viewerPeerId: string; viewerClientId: number }
  | { type: "screenShareViewerLeft"; streamId: string; viewerPeerId: string }
  | { type: "screenShareSignal"; streamId: string; fromPeerId: string; signal: ScreenSharePeerSignal }
  | { type: "screenShareError"; requestId?: string; code: ScreenShareErrorCode; message: string; params?: MessageParams };
