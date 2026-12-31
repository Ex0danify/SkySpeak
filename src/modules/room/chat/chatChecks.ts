import { MAX_LINK_PREVIEW_URL_LENGTH, MAX_POKE_MESSAGE_LENGTH, MAX_TEXT_MESSAGE_LENGTH } from "../../../protocol/index.js";
import { INVALID_CLIENT_ID, isClientId, isText, refusal, unless, type Check } from "../../../shared/payloadChecks.js";

const INVALID_TEXT_MESSAGE = refusal("INVALID_TEXT_MESSAGE", "Text message is invalid");

/** The checks of the chat commands. */
export const CHAT_CHECKS = {
  sendTextMessage: (p) => unless(isText(p.message, MAX_TEXT_MESSAGE_LENGTH), INVALID_TEXT_MESSAGE),
  sendServerMessage: (p) => unless(isText(p.message, MAX_TEXT_MESSAGE_LENGTH), INVALID_TEXT_MESSAGE),
  sendPrivateMessage: (p) =>
    unless(isText(p.message, MAX_TEXT_MESSAGE_LENGTH), INVALID_TEXT_MESSAGE) ?? unless(isClientId(p.clientId), INVALID_CLIENT_ID),
  poke: (p) =>
    unless(isClientId(p.clientId), INVALID_CLIENT_ID) ??
    unless(isText(p.message, MAX_POKE_MESSAGE_LENGTH), refusal("INVALID_POKE_MESSAGE", "Poke message is invalid")),
  getLinkPreview: (p) =>
    unless(
      isText(p.url, MAX_LINK_PREVIEW_URL_LENGTH) && (p.full === undefined || typeof p.full === "boolean"),
      refusal("INVALID_LINK_PREVIEW_REQUEST", "Link preview request is invalid"),
    ),
} satisfies Record<string, Check>;
