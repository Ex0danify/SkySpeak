export { DirectorySynchronizer } from "./directorySync.js";
export { type TSChannelDetails, type TSChannelSettings, type TSChannelType } from "./teamSpeakChannels.js";
export { IdentityLeaseStore, leaseKey } from "./identityLease.js";
export { isRecoverable, reconnectDelayMs, reconnectWindowOpen } from "./reconnectPolicy.js";
export {
  TSClient,
  type TSClientEvents,
  type TSClientOptions,
  type TSDirectorySnapshot,
  type TSGroup,
  type TSGroupChange,
  type TSVoiceData,
} from "./teamSpeakClient.js";
export { TSProbeError, probeTS } from "./teamSpeakProbe.js";
export {
  joinStreamRequest,
  removeClientFromStream,
  requestStreamInfo,
  respondJoinStreamRequest,
  setupStream,
  stopStream,
  streamSignaling,
  type CommandRequest,
  type StreamNotification,
} from "../../lib/teamspeak/index.js";
export { identityFromString, VoiceCodec, type Identity } from "../../lib/teamspeak/index.js";
export { generateIdentityAsync, type IdentitySearchOptions } from "../../lib/teamspeak/index.js";
export { TextMessageTarget, TSErrorId } from "../../lib/teamspeak/index.js";
export {
  GATEWAY_ERROR_MESSAGES,
  GatewayError,
  clientConnectionFailureCode,
  describeTSError,
  normalizeTSError,
  normalizeTSKickedReason,
  tsServerErrorCode,
} from "./errors/errors.js";
export type { TSProtocol } from "./teamSpeakProtocol.js";
