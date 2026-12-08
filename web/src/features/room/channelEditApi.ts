import { inject, provide, type InjectionKey, type Ref } from "vue";
import type { TreeChannel } from "@/features/room/roomTypes";

// What the channel tree and its menus ask of the channel editor. Like the context menu it lives at the room root, since the
// sub-features may not import each other.

/** Which entries to offer. The server told us these rights, what it kept to itself it answers with a refusal. */
export interface ChannelEditRights {
  create: boolean;
  createChild: boolean;
  edit: boolean;
  rename: boolean;
}

export interface ChannelEditApi {
  can: Readonly<Ref<ChannelEditRights>>;
  /** At the top level, or below `parent`. */
  addChannel: (parent?: TreeChannel) => void;
  editChannel: (channel: TreeChannel) => void | Promise<void>;
  renameChannel: (channel: TreeChannel) => void;
}

const key: InjectionKey<ChannelEditApi> = Symbol("room-channel-edit");

export function provideChannelEdit(api: ChannelEditApi) {
  provide(key, api);
}

/** Null outside the room (an isolated component test), where nothing is offered. */
export function useChannelEdit(): ChannelEditApi | null {
  return inject(key, null);
}
