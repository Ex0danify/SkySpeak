// Limits both sides enforce. The gateway refuses a command over them, the web stops the input before it is sent.

export const MAX_TEXT_MESSAGE_LENGTH = 8192;
export const MAX_MODERATION_REASON_LENGTH = 80;
export const MAX_AWAY_MESSAGE_LENGTH = 200;
export const MAX_POKE_MESSAGE_LENGTH = 200;
/** What a TeamSpeak server takes as a channel name. */
export const MAX_CHANNEL_NAME_LENGTH = 40;
export const MAX_CHANNEL_PASSWORD_LENGTH = 512;
/** TeamSpeak's own nickname rule, checked early to save a refused round trip. */
export const MIN_NICKNAME_LENGTH = 3;
export const MAX_NICKNAME_LENGTH = 30;
export const MAX_LINK_PREVIEW_URL_LENGTH = 2048;
/** An exported TeamSpeak identity, in the join ticket and in the `connected` frame. */
export const MAX_IDENTITY_LENGTH = 8192;
/** The largest value of a signed and an unsigned 32 bit field, as a TeamSpeak server stores them. */
export const MAX_I32 = 2 ** 31 - 1;
export const MAX_U32 = 2 ** 32 - 1;
