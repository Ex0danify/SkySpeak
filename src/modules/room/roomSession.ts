import type { LinkPreviewBudget } from "../linkPreview/index.js";

/** What the room commands need from a session. `voice` passes its entry, which satisfies this. */
export interface RoomSession {
  linkPreviewBudget: LinkPreviewBudget;
}
