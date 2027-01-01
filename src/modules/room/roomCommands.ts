import type { ClientCommandType, CommandOf, SendFrame } from "../../protocol/index.js";
import type { LinkPreviewService } from "../linkPreview/index.js";
import { runChannelCommand } from "./channels/channelCommands.js";
import { switchOwnChannel } from "./channels/switchChannel.js";
import { runModeration } from "./moderation/moderation.js";
import { moveOtherClient } from "./moderation/moveClient.js";
import { pokeClient, sendChannelMessage, sendPrivateMessage, sendServerMessage } from "./chat/messaging.js";
import { handleLinkPreview } from "./chat/linkPreview.js";
import type { RoomSession } from "./roomSession.js";

type RoomCommandType = Extract<
  ClientCommandType,
  | "sendTextMessage"
  | "sendServerMessage"
  | "sendPrivateMessage"
  | "poke"
  | "getLinkPreview"
  | "moveClient"
  | "kickClient"
  | "banClient"
  | "setServerGroup"
  | "setChannelGroup"
  | "switchChannel"
  | "createChannel"
  | "editChannel"
  | "moveChannel"
  | "deleteChannel"
  | "getChannelDetails"
>;

/** Runs one command. Returns false when it has already answered, so that no `commandCompleted` follows. */
type RoomHandler<K extends RoomCommandType> = (
  session: RoomSession,
  command: CommandOf<K>,
  send: SendFrame,
  linkPreviews?: LinkPreviewService,
) => boolean | Promise<boolean>;

export const ROOM_HANDLERS = {
  sendTextMessage: sendChannelMessage,
  sendServerMessage,
  sendPrivateMessage,
  poke: pokeClient,
  switchChannel: switchOwnChannel,
  createChannel: runChannelCommand,
  editChannel: runChannelCommand,
  moveChannel: runChannelCommand,
  deleteChannel: runChannelCommand,
  getChannelDetails: runChannelCommand,
  moveClient: moveOtherClient,
  kickClient: runModeration,
  banClient: runModeration,
  setServerGroup: runModeration,
  setChannelGroup: runModeration,
  getLinkPreview: async (session, command, send, linkPreviews) => {
    await handleLinkPreview(session, command, send, linkPreviews);
    return false;
  },
} satisfies { [K in RoomCommandType]: RoomHandler<K> };
