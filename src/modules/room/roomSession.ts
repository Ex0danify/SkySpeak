import type { LinkPreviewBudget } from "../linkPreview/index.js";
import type { TSClient } from "../teamspeak/index.js";

/** What the room commands need from a session. `voice` passes its entry, which satisfies this. */
export interface RoomSession {
  tsClient: Pick<TSClient, "sendTextMessage" | "poke" | "getChannelId">;
  /** The clients the session can see, by client id. */
  members: ReadonlyMap<number, unknown>;
  linkPreviewBudget: LinkPreviewBudget;
}
