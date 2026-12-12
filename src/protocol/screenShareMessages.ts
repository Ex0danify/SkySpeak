import type { ScreenSharePeerSignal } from "./screenShareFrames.js";

/**
 * What the browser sends about screen shares, flat and outside the command envelope. A `requestId` comes back on
 * `screenShareStarted`, `screenShareJoined`, `screenShareCompleted` or `screenShareError`.
 */
export type ScreenShareMessage =
  | { type: "screenShareList" }
  | { type: "screenShareStart"; requestId?: string; name?: string; audio?: boolean }
  | { type: "screenShareStop"; requestId?: string; streamId: string }
  | { type: "screenShareJoin"; requestId?: string; streamId: string }
  | { type: "screenShareLeave"; requestId?: string; streamId: string }
  | { type: "screenShareSignal"; streamId: string; targetPeerId: string; signal: ScreenSharePeerSignal };

export type ScreenShareMessageType = ScreenShareMessage["type"];
