/** A member as the gateway describes it, in `connected` and in the channels of `channelList`. */
export interface WireMember {
  id: number;
  nickname: string;
  /** Sent with an empty `nickname`, the browser shows its own word for an unnamed member. */
  unnamed?: boolean;
  /** Empty when the server did not tell it. */
  uid: string;
  avatar?: string;
  away?: boolean;
  awayMessage?: string;
  inputMuted?: boolean;
  outputMuted?: boolean;
  channelCommander?: boolean;
  /** Server group ids, resolved against the list of `serverGroups` frames. */
  serverGroups?: number[];
  /** The group in the member's current channel, resolved against the `channelGroups` frames. */
  channelGroupId?: number;
  /** Shares a screen, in any channel. */
  streaming?: boolean;
}

export interface WireChannel {
  id: string;
  parentID: string;
  order: string;
  name: string;
  /** Sent with an empty `name`, the browser shows its own word for an unnamed channel. */
  unnamed?: boolean;
  /** Joining needs a password. */
  hasPassword?: boolean;
  /** Where the server puts whoever asks for no channel. It cannot be deleted. */
  isDefault?: boolean;
  description: string;
  members: WireMember[];
}

/** A server group as the server lists it, in display order. `iconId` 0 means no icon. */
export interface ServerGroup {
  id: number;
  name: string;
  iconId: number;
  /** The group the server gives everyone, losing the last other one hands it back. */
  isDefault: boolean;
  /** 0 template, 1 regular, 2 query. Only a regular group is one to give or take. */
  type: number;
  /** Own power needed to give this group to a member, or to take it away. */
  addPower: number;
  removePower: number;
}

/** Channel groups come in the same shape, but hold per channel and one per member. */
export type ChannelGroup = ServerGroup;

/** A temporary channel goes when the last person leaves, a semi-permanent one with the next server restart. */
export type ChannelType = "temporary" | "semiPermanent" | "permanent";

/** A channel's settings as the server holds them, asked for when the editor opens. */
export interface ChannelDetails {
  type: ChannelType;
  isDefault: boolean;
  hasPassword: boolean;
  /** 4 is Opus voice, 5 Opus music. */
  codec: number;
  /** 0 to 10. */
  codecQuality: number;
  /** null for no limit. */
  maxClients: number | null;
  neededTalkPower: number;
  /** null when the session may not read the channel's permissions. */
  neededJoinPower: number | null;
}

/** One of the session's own permissions as the server reported it, by its TeamSpeak name. */
export interface PermissionEntry {
  name: string;
  value: number;
}

/** Who is where, which groups exist, and what the session itself may do. */
export type RosterFrame =
  | { type: "memberEnter"; id: number; nickname: string; uid: string; avatar?: string; isSelf?: boolean }
  | { type: "memberLeave"; id: number }
  | { type: "memberAvatar"; id: number; uid: string; avatar?: string }
  | { type: "memberUpdate"; id: number; uid: string; nickname: string; unnamed?: boolean }
  | { type: "channelList"; channels: WireChannel[] }
  | { type: "serverGroups"; groups: ServerGroup[] }
  | { type: "groupChange"; kind: "server" | "channel"; groupId: number; assigned: boolean; invokerId: number; invokerName: string }
  | { type: "channelGroups"; groups: ChannelGroup[] }
  | { type: "serverGroupIcon"; iconId: number; icon: string }
  | { type: "channelSwitched"; requestId?: string; channelId: string }
  | { type: "channelDetails"; requestId?: string; channelId: string; details: ChannelDetails }
  | { type: "talkState"; canSpeak: boolean }
  | { type: "chatState"; canWriteChannel: boolean; canWriteServer: boolean }
  | { type: "permissions"; entries: PermissionEntry[] };
