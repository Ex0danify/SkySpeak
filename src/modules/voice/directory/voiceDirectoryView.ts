import type { WireChannel } from "../../../protocol/index.js";
import { sniffRaster, toDataUri } from "../../../shared/rasterImage.js";
import type { TSDirectorySnapshot } from "../../teamspeak/index.js";

/** The browser gets numbers, only members that have a group carry the fields. */
export function memberGroups(client: { serverGroups: readonly string[]; channelGroupId?: number }): {
  serverGroups?: number[];
  channelGroupId?: number;
} {
  const ids = client.serverGroups.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
  return {
    ...(ids.length ? { serverGroups: ids } : {}),
    ...(client.channelGroupId ? { channelGroupId: client.channelGroupId } : {}),
  };
}

export function mapChannelTree(snapshot: TSDirectorySnapshot, avatarCache = new Map<string, string | null>()): WireChannel[] {
  return snapshot.channels.map((channel) => ({
    id: String(channel.id),
    parentID: String(channel.parentID),
    order: String(channel.order),
    name: channel.name,
    ...(channel.name ? {} : { unnamed: true }),
    ...(channel.hasPassword ? { hasPassword: true } : {}),
    ...(channel.isDefault ? { isDefault: true } : {}),
    description: channel.description || "",
    members: snapshot.clients
      .filter((client) => client.channelID === channel.id)
      .map((client) => {
        const avatar = client.uid ? avatarCache.get(client.uid) : undefined;
        return {
          id: client.id,
          nickname: client.nickname,
          ...(client.nickname ? {} : { unnamed: true }),
          uid: client.uid,
          ...(avatar ? { avatar } : {}),
          away: client.away,
          awayMessage: client.awayMessage,
          inputMuted: client.inputMuted,
          outputMuted: client.outputMuted,
          channelCommander: client.channelCommander,
          streaming: client.streaming,
          ...memberGroups(client),
        };
      }),
  }));
}

export function avatarDataUrl(data: Buffer): string | null {
  const mime = sniffRaster(data);
  return mime ? toDataUri(mime, data) : null;
}

export function normalizeDirectorySnapshot(
  snapshot: TSDirectorySnapshot,
  selfId: number,
  selfChannelId: bigint,
  nickname: string,
  requestedChannelName?: string,
): TSDirectorySnapshot {
  if (selfId <= 0) return snapshot;

  const clients = snapshot.clients.slice();
  const selfIndex = clients.findIndex((client) => client.id === selfId);
  const snapshotChannelId = selfIndex >= 0 ? clients[selfIndex]!.channelID : 0n;
  const requestedName = requestedChannelName?.trim().toLocaleLowerCase();
  const requestedChannel = requestedName
    ? snapshot.channels.find((channel) => channel.name.trim().toLocaleLowerCase() === requestedName)
    : undefined;
  const fallbackChannelId = snapshotChannelId !== 0n ? snapshotChannelId : (requestedChannel?.id ?? snapshot.channels[0]?.id ?? 0n);
  const resolvedChannelId = selfChannelId !== 0n ? selfChannelId : fallbackChannelId;
  if (selfIndex >= 0) {
    const current = clients[selfIndex]!;
    if (resolvedChannelId !== 0n) clients[selfIndex] = { ...current, channelID: resolvedChannelId };
  } else if (resolvedChannelId !== 0n) {
    clients.push({ id: selfId, nickname, uid: "", channelID: resolvedChannelId, type: 1, serverGroups: [] });
  }

  return { ...snapshot, clients };
}
