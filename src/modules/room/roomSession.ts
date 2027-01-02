import type { WireChannel } from "../../protocol/index.js";
import type { LinkPreviewBudget } from "../linkPreview/index.js";
import type { TSClient } from "../teamspeak/index.js";

/** What a command needs to know about another member. */
export interface RoomMember {
  id: number;
  uid?: string;
}

/** What the room commands need from a session. `voice` passes its entry, which satisfies this. */
export interface RoomSession {
  tsClient: Pick<
    TSClient,
    | "sendTextMessage"
    | "poke"
    | "getChannelId"
    | "getClientId"
    | "moveClient"
    | "moderation"
    | "serverGroups"
    | "channelGroups"
    | "channels"
    | "switchChannel"
    | "permissionName"
  >;
  /** The clients the session can see, by client id. */
  members: ReadonlyMap<number, RoomMember>;
  /** The channels the browser was sent last. */
  channelTree: WireChannel[];
  clientChannelId?(clientId: number): bigint | undefined;
  clientDatabaseId?(clientId: number): bigint | undefined;
  linkPreviewBudget: LinkPreviewBudget;
}
