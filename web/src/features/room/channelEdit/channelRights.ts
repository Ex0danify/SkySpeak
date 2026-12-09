import { storeToRefs } from "pinia";
import { computed } from "vue";
import { type ChannelType, type PermissionEntry, useSessionStore } from "@/features/session";

/** What the session may do to the channel tree, as far as the server told us. The menus and the editor offer no more. */
export interface ChannelRights {
  /** The kinds of channel to create, none when creating is not allowed at all. */
  createTypes: ChannelType[];
  createChild: boolean;
  createWith: { password: boolean; maxClients: boolean; talkPower: boolean; order: boolean; makeDefault: boolean };
  /** 4 is Opus voice, 5 Opus music. */
  codecs: number[];
  maxQuality: number;
  modify: {
    name: boolean;
    password: boolean;
    codec: boolean;
    quality: boolean;
    maxClients: boolean;
    talkPower: boolean;
    order: boolean;
    makeDefault: boolean;
    /** The kinds an existing channel can be turned into. */
    types: ChannelType[];
  };
  delete: boolean;
}

const TYPE_SUFFIX: [ChannelType, string][] = [
  ["permanent", "permanent"],
  ["semiPermanent", "semi_permanent"],
  ["temporary", "temporary"],
];

/** A power the server did not report is not held. */
export function channelRights(permissions: readonly PermissionEntry[]): ChannelRights {
  const value = (name: string) => permissions.find((entry) => entry.name === name)?.value ?? 0;
  const has = (name: string) => value(name) > 0;
  const types = (prefix: string) => TYPE_SUFFIX.filter(([, suffix]) => has(`${prefix}_${suffix}`)).map(([type]) => type);
  return {
    createTypes: types("b_channel_create"),
    createChild: has("b_channel_create_child"),
    createWith: {
      password: has("b_channel_create_with_password"),
      maxClients: has("b_channel_create_with_maxclients"),
      talkPower: has("b_channel_create_with_needed_talk_power"),
      order: has("b_channel_create_with_sortorder"),
      makeDefault: has("b_channel_create_with_default"),
    },
    codecs: [
      ...(has("b_channel_create_modify_with_codec_opusvoice") ? [4] : []),
      ...(has("b_channel_create_modify_with_codec_opusmusic") ? [5] : []),
    ],
    maxQuality: Math.min(10, Math.max(0, value("i_channel_create_modify_with_codec_maxquality"))),
    modify: {
      name: has("b_channel_modify_name"),
      password: has("b_channel_modify_password"),
      codec: has("b_channel_modify_codec"),
      quality: has("b_channel_modify_codec_quality"),
      maxClients: has("b_channel_modify_maxclients"),
      talkPower: has("b_channel_modify_needed_talk_power"),
      order: has("b_channel_modify_sortorder"),
      makeDefault: has("b_channel_modify_make_default"),
      types: types("b_channel_modify_make"),
    },
    delete: types("b_channel_delete").length > 0,
  };
}

/** Whether the editor has anything to offer on an existing channel. Its place in the tree is the move dialog's. */
export function canEditChannel({ modify }: ChannelRights): boolean {
  const { name, password, codec, quality, maxClients, talkPower, makeDefault, types } = modify;
  return name || password || codec || quality || maxClients || talkPower || makeDefault || types.length > 0;
}

export function useChannelRights() {
  const { permissions } = storeToRefs(useSessionStore());
  return computed(() => channelRights(permissions.value));
}
