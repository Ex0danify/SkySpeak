import { MAX_LINK_PREVIEW_URL_LENGTH } from "../../../protocol/index.js";
import { isText, refusal, unless, type Check } from "../../../shared/payloadChecks.js";

/** The checks of the chat commands. */
export const CHAT_CHECKS = {
  getLinkPreview: (p) =>
    unless(
      isText(p.url, MAX_LINK_PREVIEW_URL_LENGTH) && (p.full === undefined || typeof p.full === "boolean"),
      refusal("INVALID_LINK_PREVIEW_REQUEST", "Link preview request is invalid"),
    ),
} satisfies Record<string, Check>;
