import type { SessionChannel, SessionClient, SessionView } from "../../lib/teamspeak/index.js";
import type { TSClientInfo, TSClientStatus, TSDirectoryChannel, TSDirectorySnapshot } from "./teamSpeakMessages.js";

// The lib's session model in the field names TSClient hands on.

const directoryChannel = (channel: SessionChannel): TSDirectoryChannel => ({
  id: channel.id,
  parentID: channel.parentId,
  order: channel.order,
  name: channel.name,
  description: channel.topic,
  hasPassword: channel.hasPassword,
  isDefault: channel.isDefault,
});

export const directoryClient = (client: SessionClient): TSClientInfo & TSClientStatus => ({
  id: client.id,
  nickname: client.nickname,
  uid: client.uid,
  databaseId: client.databaseId,
  serverGroups: client.serverGroups.map(String),
  channelGroupId: client.channelGroupId,
  channelID: client.channelId,
  type: client.type,
  away: client.away,
  awayMessage: client.awayMessage,
  inputMuted: client.inputMuted,
  outputMuted: client.outputMuted,
  channelCommander: client.channelCommander,
  streaming: client.streaming,
});

/** Plain copies, so whoever receives them cannot change the session. */
export const directorySnapshot = (session: SessionView): TSDirectorySnapshot => ({
  channels: session.channels().map(directoryChannel),
  clients: session.clients().map(directoryClient),
});
