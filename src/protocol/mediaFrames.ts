import type { AudioErrorCode, WebRtcErrorCode } from "./protocolCodes.js";

export type MediaFrame =
  | { type: "voiceActivity"; clientIds: number[] }
  | { type: "whisperTargets"; targetIds: number[]; active: boolean }
  | { type: "audioError"; code: AudioErrorCode; detail?: string }
  | { type: "webrtcAnswer"; payload: { sdp: string } }
  | { type: "webrtcError"; code: WebRtcErrorCode };
