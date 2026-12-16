export { DirectorySynchronizer } from "./directorySync.js";
export { type TSChannelDetails, type TSChannelSettings, type TSChannelType } from "./teamSpeakChannels.js";
export { IdentityLeaseStore } from "./identityLease.js";
export { isRecoverable, reconnectDelayMs, reconnectWindowOpen } from "./reconnectPolicy.js";
export {
  TSClient,
  type TSClientOptions,
  type TSDirectorySnapshot,
  type TSGroup,
  type TSGroupChange,
  type TSRawNotification,
  type TSVoiceData,
} from "./teamSpeakClient.js";
export { TeamSpeakProbeError, probeTeamSpeak } from "./teamSpeakProbe.js";
export { buildTeamSpeakCommand } from "./teamSpeakCommand.js";
export { identityFromString, type Identity } from "../../lib/teamspeak/index.js";
export { generateIdentityAsync, type IdentitySearchOptions } from "../../lib/teamspeak/index.js";
export {
  GATEWAY_ERROR_MESSAGES,
  GatewayError,
  clientConnectionFailureCode,
  describeTeamSpeakError,
  normalizeTeamSpeakError,
  normalizeTeamSpeakKickedReason,
  teamSpeakServerErrorCode,
  type GatewayErrorCode,
} from "./errors/errors.js";
export type { TeamSpeakProtocol } from "./teamSpeakProtocol.js";
