import type { ClientCommand, CommandOf, MessageCode, SendFrame } from "../../../protocol/index.js";
import type { ChannelMember, WebClientEntry } from "../voiceTypes.js";

type ModerationCommand = CommandOf<"kickClient" | "banClient" | "setServerGroup" | "setChannelGroup">;

const MODERATION_TYPES: ReadonlySet<ClientCommand["type"]> = new Set<ModerationCommand["type"]>([
  "kickClient",
  "banClient",
  "setServerGroup",
  "setChannelGroup",
]);

export const isModerationCommand = (command: ClientCommand): command is ModerationCommand => MODERATION_TYPES.has(command.type);

type Refuse = (code: MessageCode, message: string) => false;

const NOT_FOUND = ["CLIENT_NOT_FOUND", "Client is offline or not visible"] as const;

/**
 * Runs a kick, ban or group change after checking it against what the gateway itself knows of the room. Whether the
 * administrator may do it is the server's call, its refusal reaches the caller like any other failed command.
 * Returns false when it answered with an error instead of running.
 */
export async function runModeration(entry: WebClientEntry, command: ModerationCommand, send: SendFrame): Promise<boolean> {
  const refuse: Refuse = (code, message) => {
    send({ type: "error", requestId: command.requestId, error: { code, message, recoverable: false } });
    return false;
  };
  const { clientId } = command.payload;
  const member = entry.members.get(clientId);
  if (!member) return refuse(...NOT_FOUND);
  const isSelf = clientId === entry.tsClient.getClientId();
  if (command.type === "kickClient" || command.type === "banClient") {
    return isSelf ? refuse("CANNOT_MODERATE_SELF", "You cannot kick or ban yourself") : punish(entry, command, member, refuse);
  }
  return assignGroup(entry, command, member, isSelf, refuse);
}

async function punish(
  entry: WebClientEntry,
  command: CommandOf<"kickClient" | "banClient">,
  member: ChannelMember,
  refuse: Refuse,
): Promise<boolean> {
  const moderation = entry.tsClient.moderation();
  const reason = command.payload.message?.trim() ?? "";
  if (command.type === "kickClient") {
    await moderation.kick(member.id, command.payload.scope, reason);
    return true;
  }
  if (!member.uid) return refuse(...NOT_FOUND);
  await moderation.ban(member.uid, command.payload.seconds, reason);
  return true;
}

async function assignGroup(
  entry: WebClientEntry,
  command: CommandOf<"setServerGroup" | "setChannelGroup">,
  member: ChannelMember,
  isSelf: boolean,
  refuse: Refuse,
): Promise<boolean> {
  const { tsClient } = entry;
  const moderation = tsClient.moderation();
  const groupId = command.payload.groupId;
  const known = command.type === "setServerGroup" ? tsClient.serverGroups() : tsClient.channelGroups();
  if (!known.some((group) => group.id === groupId)) return refuse("GROUP_NOT_FOUND", "Group is unavailable");
  const databaseId = entry.clientDatabaseId?.(member.id) ?? (await moderation.databaseId(member.id));
  if (databaseId === undefined) return refuse(...NOT_FOUND);

  if (command.type === "setServerGroup") {
    await moderation.setServerGroup(groupId, databaseId, command.payload.assigned);
    return true;
  }
  const channelId = entry.clientChannelId?.(member.id) ?? (isSelf ? tsClient.getChannelId() : undefined);
  if (channelId === undefined) return refuse(...NOT_FOUND);
  await moderation.setChannelGroup(groupId, channelId, databaseId);
  return true;
}
