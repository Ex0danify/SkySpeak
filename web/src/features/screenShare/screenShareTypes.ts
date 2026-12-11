import type { ScreenShareStreamDescription, ScreenShareViewerDescription } from "@protocol";

export type { ScreenSharePeerSignal as ScreenShareSignal } from "@protocol";

export interface ScreenShareStream extends Omit<ScreenShareStreamDescription, "viewers"> {
  viewers: ScreenShareViewer[];
}

export interface ScreenShareViewer extends ScreenShareViewerDescription {
  /** Resolved from the member directory before display, never sent by the gateway. */
  avatar?: string;
}

export interface ScreenShareOutputSettings {
  maxWidth?: number;
  maxHeight?: number;
  maxFrameRate?: number;
}

export interface ScreenShareCaptureStats {
  width: number | null;
  height: number | null;
  frameRate: number | null;
}

export interface ScreenSharePeerStats {
  peerId: string;
  role: "owner" | "viewer";
  direction: "outbound" | "inbound";
  connectionState: string;
  iceConnectionState: string;
  codec: string | null;
  candidateType: string | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  bitrateKbps: number | null;
  packetsLost: number | null;
  packetsTotal: number | null;
  lossPercent: number | null;
  framesDropped: number | null;
  jitterMs: number | null;
  roundTripTimeMs: number | null;
  availableOutgoingBitrateKbps: number | null;
  qualityLimitationReason: string | null;
}

export interface ScreenShareWebRtcStats {
  updatedAt: number | null;
  capture: ScreenShareCaptureStats | null;
  peers: ScreenSharePeerStats[];
}
