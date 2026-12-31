import type { ClientCommandType, CommandOf, SendFrame } from "../../protocol/index.js";
import type { LinkPreviewService } from "../linkPreview/index.js";
import { handleLinkPreview } from "./chat/linkPreview.js";
import type { RoomSession } from "./roomSession.js";

type RoomCommandType = Extract<ClientCommandType, "getLinkPreview">;

/** Runs one command. Returns false when it has already answered, so that no `commandCompleted` follows. */
type RoomHandler<K extends RoomCommandType> = (
  session: RoomSession,
  command: CommandOf<K>,
  send: SendFrame,
  linkPreviews?: LinkPreviewService,
) => boolean | Promise<boolean>;

export const ROOM_HANDLERS = {
  getLinkPreview: async (session, command, send, linkPreviews) => {
    await handleLinkPreview(session, command, send, linkPreviews);
    return false;
  },
} satisfies { [K in RoomCommandType]: RoomHandler<K> };
