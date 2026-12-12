import type { AudioErrorCode, WebRtcErrorCode } from "./protocolCodes.js";

/** An SDP description in the shape RTCPeerConnection takes it. */
export interface WebRtcDescription {
  type: "offer" | "answer";
  sdp: string;
}

export type MediaFrame =
  | { type: "voiceActivity"; clientIds: number[] }
  | { type: "whisperTargets"; targetIds: number[]; active: boolean }
  | { type: "audioError"; code: AudioErrorCode; detail?: string }
  | { type: "webrtcAnswer"; payload: { sdp: WebRtcDescription } }
  | { type: "webrtcError"; code: WebRtcErrorCode };
