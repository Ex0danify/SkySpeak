// Public API of the client. Everything else in this folder is internal.
export { TSErrorId, tsErrorIdName, type TSErrorIdName } from "./errors/errorIds.js";
export {
  CommandTimeoutError,
  FileTransferError,
  HandshakeError,
  InvalidIdentityError,
  TSError,
  TSServerError,
  TSTransportError,
  type FileTransferErrorCode,
  type TSServerErrorFields,
  type TSTransportErrorCode,
} from "./errors/teamSpeakErrors.js";
export { generateIdentity, Identity, identityFromString } from "./crypto/identity.js";
export { generateIdentityAsync, upgradeIdentity, type IdentitySearchOptions } from "./crypto/identityWorker.js";
export { ts3Uid, ts6Uid } from "./crypto/uid.js";
export { escapeCommandValue, unescapeCommandValue } from "./wire/commandEscape.js";
export { type CommandRow } from "./wire/commandRows.js";
export {
  buildCommand,
  parseCommand,
  type BuildCommandOptions,
  type CommandParams,
  type CommandValue,
  type ParseCommandOptions,
  type ParsedCommand,
} from "./wire/commandText.js";
export { parseBool, parseI32, parseList, parseU16, parseU32, parseU64, parseU8 } from "./wire/commandValues.js";
export { type ServerCommand } from "./wire/serverCommand.js";
export { INIT_VERSION } from "./handshake/init1.js";
export { type ClientInitOptions } from "./handshake/clientInit.js";
export { VERSION_PROFILES, type VersionProfile, type VersionProfileName } from "./handshake/versionProfiles.js";
export {
  runHandshake,
  type ConnectionEvents,
  type HandshakeMode,
  type HandshakeConnection,
  type HandshakeOptions,
} from "./handshake/handshake.js";
export { probeServer, type ProbeServerOptions, type ProbeServerResult } from "./handshake/probeServer.js";
export {
  CommandTracker,
  type CommandInput,
  type CommandOptions,
  type CommandRequest,
  type CommandSink,
  type CommandTrackerEvents,
  type CommandTrackerOptions,
} from "./command/commandTracker.js";
export {
  CommandScheduler,
  type CommandPriority,
  type CommandSchedulerOptions,
  type ScheduledCommandOptions,
} from "./command/commandScheduler.js";
export { FloodBudget, type FloodBudgetOptions } from "./command/floodBudget.js";
export {
  banUid,
  channelList,
  channelSubscribe,
  channelSubscribeAll,
  clientDisconnect,
  clientInfo,
  clientKick,
  clientList,
  clientMove,
  clientPoke,
  clientUpdate,
  permissionList,
  sendTextMessage,
  serverGroupAddClient,
  serverGroupDelClient,
  setClientChannelGroup,
  TextMessageTarget,
  version,
  type ClientMoveOptions,
  type ClientUpdateProperties,
  type KickScope,
  type TextMessageTargetMode,
} from "./command/clientCommands.js";
export {
  channelAddPermission,
  channelCreate,
  channelDelete,
  channelEdit,
  channelInfo,
  channelMove,
  channelPermissionList,
  type ChannelSettings,
  type ChannelType,
} from "./command/channelCommands.js";
export {
  joinStreamRequest,
  removeClientFromStream,
  requestStreamInfo,
  respondJoinStreamRequest,
  setupStream,
  stopStream,
  streamSignaling,
  type JoinStreamResponse,
  type StreamSetup,
} from "./command/streamCommands.js";
export { parseStreamNotification, type StreamNotification } from "./command/streamNotifications.js";
export { type ChannelFields, type SessionChannel } from "./session/channelTree.js";
export { type ClientFields, type SessionClient } from "./session/clientRegistry.js";
export { type Invoker } from "./session/propertyFields.js";
export { type ServerFields, type SessionGroup, type SessionServer } from "./session/serverInfo.js";
export { ReasonId, type SessionEvent, type SessionEventType } from "./session/sessionEvents.js";
export { TextPermission, type PermissionEntry } from "./session/permissions.js";
export { type SessionSelf, type SessionView } from "./session/sessionState.js";
export { type ClosedEvent, type ConnectionEvent, type ConnectionEventMap } from "./client/clientEvents.js";
export {
  CodecEncryptionMode,
  MAX_WHISPER_TARGETS,
  VoiceCodec,
  WhisperGroupTarget,
  WhisperGroupType,
  type VoiceEncryption,
  type VoiceEvent,
  type WhisperTargets,
} from "./client/clientVoice.js";
export { type ClientAvatar, type DownloadFileOptions } from "./client/connectionDownloads.js";
export { type ConnectionState, TSConnection, type TSConnectionOptions } from "./client/teamSpeakConnection.js";
export { avatarDeletePath, avatarDownloadPath, avatarFileKey } from "./fileTransfer/avatarFiles.js";
export { iconDownloadPath, isBuiltinIconId } from "./fileTransfer/iconFiles.js";
export { type TcpConnect } from "./fileTransfer/fileDownload.js";
export { type DownloadRequest } from "./fileTransfer/fileTransferTickets.js";
export {
  type AddressSource,
  DEFAULT_SERVER_PORT,
  type LookupTimers,
  resolveAddress,
  type ResolveAddressOptions,
  type ResolvedAddress,
  type SrvLookup,
  type SrvRecord,
} from "./discovery/addressResolver.js";
export { type TsdnsQuery } from "./discovery/tsdns.js";
export { type DatagramChannel, type DatagramChannelFactory, type UdpAddress } from "./transport/udpChannel.js";
