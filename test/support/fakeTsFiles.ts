import { TeamSpeakServerError } from "../../src/lib/teamspeak/index.js";
import type { TSClientAvatar, TSGroup } from "../../src/modules/teamspeak/teamSpeakClient.js";
import type { TSChannelDetails, TSChannelSettings } from "../../src/modules/teamspeak/index.js";
import type { PermissionEntry } from "../../src/lib/teamspeak/index.js";
import type { FakeTSClient } from "./fakeTsClient.js";

/** The avatar the fake server holds for a client, null for an unknown one or one that is not `expectedUid` any more. */
export async function fakeAvatar(client: FakeTSClient, clientId: number, expectedUid: string): Promise<TSClientAvatar | null> {
  client.ready();
  await client.server.step("avatar");
  const member = client.server.members.get(clientId);
  if (!member || (expectedUid && member.uid !== expectedUid)) return null;
  return client.server.avatars.get(member.uid) ?? null;
}

/** The group lists the fake server sends, and the icon files by icon id. */
export class FakeGroups {
  server: TSGroup[] = [];
  channel: TSGroup[] = [];
  readonly icons = new Map<number, Buffer>();
}

/** The group powers the fake server reports to whoever may moderate, like an admin's 75. A guest gets none. */
export const fakeGroupPowers = (allowed: boolean): PermissionEntry[] =>
  allowed
    ? [
        { name: "i_group_member_add_power", value: 75 },
        { name: "i_group_member_remove_power", value: 75 },
      ]
    : [];

const moderationLogs = new WeakMap<FakeTSClient, Record<string, unknown>[]>();

/** What a client asked the server to do to others, in order. */
export const moderationLog = (client: FakeTSClient): Record<string, unknown>[] => {
  if (!moderationLogs.has(client)) moderationLogs.set(client, []);
  return moderationLogs.get(client)!;
};

/**
 * The moderation of a fake client. It needs the rights of moving others, so a guest is refused like on a real server.
 * The fake server has no database: an id is the client id plus 1000, so a mix-up with the client id shows.
 */
export function fakeModeration(client: FakeTSClient) {
  const { server } = client;
  const act = async (entry: Record<string, unknown>) => {
    client.ready();
    await server.step("moderation");
    if (!server.canMove(client.uid)) throw new TeamSpeakServerError({ id: 2568, serverMessage: "insufficient client permissions" });
    moderationLog(client).push(entry);
  };
  // The server names the invoker ahead of the update of the member, like the real one.
  const tell = (kind: "server" | "channel", groupId: number, clientId: number, assigned: boolean) =>
    server.broadcast("groupChanged", {
      kind,
      groupId,
      clientId,
      assigned,
      invokerId: client.getClientId(),
      invokerName: client.options.nickname,
    });
  return {
    async kick(clientId: number, scope: "channel" | "server", reason = ""): Promise<void> {
      await act({ action: "kick", clientId, scope, reason });
      const target = server.connected.get(clientId);
      if (scope === "server" && target) server.kick(target, reason);
    },
    async ban(uid: string, seconds: number, reason = ""): Promise<void> {
      await act({ action: "ban", uid, seconds, reason });
      const target = [...server.connected.values()].find((connected) => connected.uid === uid);
      if (target) server.kick(target, reason, true, seconds);
      else server.bannedUids.add(uid);
    },
    async setServerGroup(groupId: number, databaseId: bigint, assigned: boolean): Promise<void> {
      await act({ action: "serverGroup", groupId, databaseId, assigned });
      const id = Number(databaseId - 1000n);
      tell("server", groupId, id, assigned);
      const others = (server.members.get(id)?.serverGroups ?? []).filter((group) => group !== String(groupId));
      server.updateMember(id, { serverGroups: assigned ? [...others, String(groupId)] : others });
    },
    async setChannelGroup(groupId: number, channelId: bigint, databaseId: bigint): Promise<void> {
      await act({ action: "channelGroup", groupId, channelId, databaseId });
      const id = Number(databaseId - 1000n);
      tell("channel", groupId, id, true);
      server.updateMember(id, { channelGroupId: groupId });
    },
    async databaseId(clientId: number): Promise<bigint | undefined> {
      return server.members.has(clientId) ? BigInt(clientId) + 1000n : undefined;
    },
  };
}

export async function fakeGroupIcon(client: FakeTSClient, iconId: number): Promise<Buffer | null> {
  client.ready();
  await client.server.step("groupIcon");
  return client.server.groups.icons.get(iconId) ?? null;
}

const channelLogs = new WeakMap<FakeTSClient, Record<string, unknown>[]>();

/** What a client asked the server to do to the channel tree, in order. */
export const channelLog = (client: FakeTSClient): Record<string, unknown>[] => {
  if (!channelLogs.has(client)) channelLogs.set(client, []);
  return channelLogs.get(client)!;
};

const refused = (id: number, serverMessage: string) => new TeamSpeakServerError({ id, serverMessage });

/**
 * The channel tree of a fake client. Changing it takes the rights of moving others, so a guest is refused like on a
 * real server. The tree follows what was asked: a new channel gets the next id, a delete takes the subchannels along
 * and sends everyone inside to the default channel. Codec, limit and powers are logged only.
 */
export function fakeChannels(client: FakeTSClient) {
  const { server } = client;
  const act = async (entry: Record<string, unknown>) => {
    client.ready();
    await server.step("channels");
    if (!server.canMove(client.uid)) throw refused(2568, "insufficient client permissions");
    channelLog(client).push(entry);
  };
  const announce = () => server.broadcast("directorySnapshot", server.snapshot());
  const existing = (id: bigint) => {
    const channel = server.channels.get(id);
    if (!channel) throw refused(768, "invalid channelID");
    return channel;
  };
  const nameFree = (name: string, parentId: bigint, except = 0n) => {
    for (const other of server.channels.values()) {
      if (other.id !== except && (other.parentId ?? 0n) === parentId && other.name === name)
        throw refused(771, "channel name is already in use");
    }
  };
  const below = (id: bigint): bigint[] => [
    id,
    ...[...server.channels.values()].filter((channel) => channel.parentId === id).flatMap((channel) => below(channel.id)),
  ];

  return {
    async create(settings: TSChannelSettings & { name: string }, parentId = 0n): Promise<void> {
      await act({ action: "create", settings, parentId });
      nameFree(settings.name, parentId);
      const id = [...server.channels.keys()].reduce((highest, key) => (key > highest ? key : highest), 0n) + 1n;
      server.channels.set(id, {
        id,
        name: settings.name,
        ...(parentId ? { parentId } : {}),
        ...(settings.password ? { password: settings.password } : {}),
      });
      announce();
    },
    async edit(id: bigint, settings: TSChannelSettings): Promise<void> {
      await act({ action: "edit", id, settings });
      const channel = existing(id);
      if (settings.name !== undefined) {
        nameFree(settings.name, channel.parentId ?? 0n, id);
        channel.name = settings.name;
      }
      if (settings.password !== undefined) channel.password = settings.password || undefined;
      announce();
    },
    async move(id: bigint, parentId: bigint, order = 0n): Promise<void> {
      await act({ action: "move", id, parentId, order });
      const channel = existing(id);
      nameFree(channel.name, parentId, id);
      channel.parentId = parentId || undefined;
      announce();
    },
    async reorder(id: bigint, order: bigint): Promise<void> {
      await act({ action: "reorder", id, order });
      existing(id);
    },
    async delete(id: bigint, force: boolean): Promise<void> {
      await act({ action: "delete", id, force });
      existing(id);
      const gone = new Set(below(id));
      for (const member of [...server.members.values()]) {
        if (gone.has(member.channelID)) server.moveMember(member.id, server.defaultChannelId);
      }
      for (const channelId of gone) server.channels.delete(channelId);
      announce();
    },
    async setJoinPower(id: bigint, power: number): Promise<void> {
      await act({ action: "joinPower", id, power });
    },
    async details(id: bigint): Promise<TSChannelDetails | undefined> {
      client.ready();
      await server.step("channels");
      const channel = server.channels.get(id);
      if (!channel) return undefined;
      return {
        type: "permanent",
        isDefault: id === server.defaultChannelId,
        hasPassword: Boolean(channel.password),
        codec: 4,
        codecQuality: 5,
        maxClients: null,
        neededTalkPower: 0,
        neededJoinPower: server.canMove(client.uid) ? 0 : null,
      };
    },
  };
}
