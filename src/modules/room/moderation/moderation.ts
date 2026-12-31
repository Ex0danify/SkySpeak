import type { CommandOf, MessageCode, SendFrame } from "../../../protocol/index.js";
import { commandRefusal } from "../refusal.js";
import type { RoomMember, RoomSession } from "../roomSession.js";

type ModerationCommand = CommandOf<"kickClient" | "banClient" | "setServerGroup" | "setChannelGroup">;

type Refuse = (code: MessageCode, message: string) => false;

const NOT_FOUND = ["CLIENT_NOT_FOUND", "Client is offline or not visible"] as const;

/**
 * Runs a kick, ban or group change after checking it against what the gateway itself knows of the room. Whether the
 * administrator may do it is the server's call, its refusal reaches the caller like any other failed command.
 * Returns false when it answered with an error instead of running.
 */
export async function runModeration(session: RoomSession, command: ModerationCommand, send: SendFrame): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId } = command.payload;
  const member = session.members.get(clientId);
  if (!member) return refuse(...NOT_FOUND);
  const isSelf = clientId === session.tsClient.getClientId();
  if (command.type === "kickClient" || command.type === "banClient") {
    return isSelf ? refuse("CANNOT_MODERATE_SELF", "You cannot kick or ban yourself") : punish(session, command, member, refuse);
  }
  return assignGroup(session, command, member, isSelf, refuse);
}

async function punish(
  session: RoomSession,
  command: CommandOf<"kickClient" | "banClient">,
  member: RoomMember,
  refuse: Refuse,
): Promise<boolean> {
  const moderation = session.tsClient.moderation();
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
  session: RoomSession,
  command: CommandOf<"setServerGroup" | "setChannelGroup">,
  member: RoomMember,
  isSelf: boolean,
  refuse: Refuse,
): Promise<boolean> {
  const { tsClient } = session;
  const moderation = tsClient.moderation();
  const groupId = command.payload.groupId;
  const known = command.type === "setServerGroup" ? tsClient.serverGroups() : tsClient.channelGroups();
  if (!known.some((group) => group.id === groupId)) return refuse("GROUP_NOT_FOUND", "Group is unavailable");
  const databaseId = session.clientDatabaseId?.(member.id) ?? (await moderation.databaseId(member.id));
  if (databaseId === undefined) return refuse(...NOT_FOUND);

  if (command.type === "setServerGroup") {
    await moderation.setServerGroup(groupId, databaseId, command.payload.assigned);
    return true;
  }
  const channelId = session.clientChannelId?.(member.id) ?? (isSelf ? tsClient.getChannelId() : undefined);
  if (channelId === undefined) return refuse(...NOT_FOUND);
  await moderation.setChannelGroup(groupId, channelId, databaseId);
  return true;
}
