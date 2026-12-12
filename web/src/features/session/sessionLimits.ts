import { MAX_IDENTITY_LENGTH } from "@protocol";

/** Bounds for what the gateway (and through it other TeamSpeak users) can make the session store hold. */
export const MAX_CHAT_MESSAGES = 500;
export const MAX_SERVER_EVENTS = 500;
export const MAX_POKE_NOTIFICATIONS = 20;
export const MAX_CHAT_TEXT_LENGTH = 20000;
export const MAX_POKE_TEXT_LENGTH = 2000;
/** Clamp for nicknames and group names that arrive from TeamSpeak, wider than what this client may send. */
export const MAX_RECEIVED_NAME_LENGTH = 128;
export const MAX_AVATAR_LENGTH = 512 * 1024;

/** Appends items and drops the oldest entries beyond `max`. */
export function pushBounded<T>(list: T[], max: number, ...items: T[]): void {
  list.push(...items);
  if (list.length > max) list.splice(0, list.length - max);
}

export function clampText(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

/** An exported identity from the gateway. One over the limit is ignored, the browser keeps what it has. */
export function readIdentity(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= MAX_IDENTITY_LENGTH ? value : undefined;
}

/** An avatar is a data URL; one over the limit is treated as no avatar. */
export function readAvatar(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= MAX_AVATAR_LENGTH ? value : undefined;
}
