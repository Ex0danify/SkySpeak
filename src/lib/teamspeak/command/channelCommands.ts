import { hashPassword } from "../handshake/clientInit.js";
import type { CommandValue } from "../wire/commandText.js";
import { channelId } from "./clientCommands.js";
import type { CommandRequest } from "./commandTracker.js";

/** A temporary channel is deleted once it is empty, a semi-permanent one with the next server restart. */
export type ChannelType = "temporary" | "semiPermanent" | "permanent";

/** What a channel is created with or changed to. Anything left out keeps its value, or gets the server's default. */
export interface ChannelSettings {
  name?: string;
  /** Plain text, it goes out hashed like in `clientmove`. An empty one removes the password. */
  password?: string;
  codec?: number;
  /** 0 to 10, the server caps it at what the session may set. */
  codecQuality?: number;
  type?: ChannelType;
  /** The server takes the flag from the channel that had it, it cannot be taken away. */
  makeDefault?: true;
  /** `null` lifts the limit. */
  maxClients?: number | null;
  neededTalkPower?: number;
  /** The sibling to sit below, 0n for the first place. */
  order?: bigint;
}

const MAX_I32 = 2 ** 31 - 1;

const TYPE_FLAGS: Readonly<Record<ChannelType, { permanent: boolean; semiPermanent: boolean }>> = {
  temporary: { permanent: false, semiPermanent: false },
  semiPermanent: { permanent: false, semiPermanent: true },
  permanent: { permanent: true, semiPermanent: false },
};

function integer(what: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new TypeError(`Invalid TeamSpeak ${what}: ${value}`);
  return value;
}

function channelName(name: string): string {
  if (!name.trim()) throw new TypeError("A TeamSpeak channel needs a name");
  return name;
}

function settingsParams(settings: ChannelSettings): [string, CommandValue][] {
  const { name, password, codec, codecQuality, type, makeDefault, maxClients, neededTalkPower, order } = settings;
  const params: [string, CommandValue][] = [];
  if (name !== undefined) params.push(["channel_name", channelName(name)]);
  // A plain password is accepted too and then matches nothing a client sends.
  if (password !== undefined) params.push(["channel_password", hashPassword(password)]);
  if (codec !== undefined) params.push(["channel_codec", integer("channel codec", codec, 0, 0xff)]);
  if (codecQuality !== undefined) params.push(["channel_codec_quality", integer("codec quality", codecQuality, 0, 10)]);
  // The server refuses one flag without the other.
  if (type !== undefined) {
    params.push(["channel_flag_permanent", TYPE_FLAGS[type].permanent], ["channel_flag_semi_permanent", TYPE_FLAGS[type].semiPermanent]);
  }
  if (makeDefault) params.push(["channel_flag_default", true]);
  // The flag decides, a number alone is accepted and limits nothing.
  if (maxClients !== undefined) {
    const limit = maxClients === null ? -1 : integer("channel client limit", maxClients, 0, MAX_I32);
    params.push(["channel_maxclients", limit], ["channel_flag_maxclients_unlimited", maxClients === null]);
  }
  if (neededTalkPower !== undefined) {
    params.push(["channel_needed_talk_power", integer("needed talk power", neededTalkPower, -MAX_I32, MAX_I32)]);
  }
  if (order !== undefined) params.push(["channel_order", channelId(order)]);
  return params;
}

/**
 * The server moves the creator into a temporary channel, a permanent or semi-permanent one leaves them where they are.
 * Temporary is what a channel without type flags becomes, so none are sent for it.
 */
export function channelCreate(settings: ChannelSettings & { name: string }, parentId = 0n): CommandRequest {
  const { type, ...rest } = settings;
  const params = settingsParams(type === "temporary" ? rest : settings);
  if (parentId !== 0n) params.push(["cpid", channelId(parentId)]);
  return { name: "channelcreate", params };
}

/**
 * All or nothing, one refused property leaves the others unchanged too. `order` moves the channel among its siblings,
 * `channelmove` refuses that. Turning an empty channel temporary deletes it at once.
 */
export function channelEdit(id: bigint, settings: ChannelSettings): CommandRequest {
  const params = settingsParams(settings);
  if (params.length === 0) throw new TypeError("channeledit needs at least one property");
  return { name: "channeledit", params: [["cid", channelId(id)], ...params] };
}

/** To another parent only, 0n for the top level. Inside its own parent the server answers "already member of channel". */
export function channelMove(id: bigint, parentId: bigint, order = 0n): CommandRequest {
  return {
    name: "channelmove",
    params: [
      ["cid", channelId(id)],
      ["cpid", channelId(parentId)],
      ["order", channelId(order)],
    ],
  };
}

/**
 * Takes the subchannels along. Without `force` the server deletes only the empty part of an occupied tree and still
 * answers ok, with it everyone inside lands in the default channel.
 */
export function channelDelete(id: bigint, force: boolean): CommandRequest {
  return {
    name: "channeldelete",
    params: [
      ["cid", channelId(id)],
      ["force", force],
    ],
  };
}

/** Every property of one channel. `notifychannelcreated` leaves out what has its default value, this does not. */
export function channelInfo(id: bigint): CommandRequest {
  return { name: "channelinfo", params: { cid: channelId(id) } };
}

/** The answer comes as `notifychannelpermlist` before the command completes. Needs `b_virtualserver_channel_permission_list`. */
export function channelPermissionList(id: bigint): CommandRequest {
  return { name: "channelpermlist", params: { cid: channelId(id) }, flags: ["permsid"] };
}

/** For what is a permission of the channel and no property, like `i_channel_needed_join_power`. */
export function channelAddPermission(id: bigint, permission: string, value: number): CommandRequest {
  if (!permission) throw new TypeError("A channel permission needs a name");
  return {
    name: "channeladdperm",
    params: [
      ["cid", channelId(id)],
      ["permsid", permission],
      ["permvalue", integer("permission value", value, -MAX_I32, MAX_I32)],
    ],
  };
}
