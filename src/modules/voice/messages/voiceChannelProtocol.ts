import type { ProtocolCode } from "../../../shared/messageCodes.js";

// What a TeamSpeak server takes as a channel name. The web form enforces the same number.
const MAX_CHANNEL_NAME_LENGTH = 40;
const MAX_CHANNEL_PASSWORD_LENGTH = 512;
const MAX_I32 = 2 ** 31 - 1;

type Payload = Record<string, unknown>;
type ProtocolError = { code: ProtocolCode; message: string };

const INVALID_ID: ProtocolError = { code: "INVALID_CHANNEL_ID", message: "Channel id is invalid" };
const INVALID_REQUEST: ProtocolError = { code: "INVALID_CHANNEL_REQUEST", message: "Channel request is invalid" };

const isId = (value: unknown): boolean => typeof value === "string" && /^\d{1,20}$/.test(value);
const isOptionalId = (value: unknown): boolean => value === undefined || isId(value);
const isInteger = (value: unknown, min: number, max: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** The settings a channel is created with or changed to, each with its check. A key that is absent is left alone. */
const SETTINGS = new Map<string, (value: unknown) => boolean>([
  ["name", (value) => typeof value === "string" && value.trim().length > 0 && value.length <= MAX_CHANNEL_NAME_LENGTH],
  ["password", (value) => typeof value === "string" && value.length <= MAX_CHANNEL_PASSWORD_LENGTH],
  // TeamSpeak 6 takes Opus voice and Opus music only.
  ["codec", (value) => value === 4 || value === 5],
  ["codecQuality", (value) => isInteger(value, 0, 10)],
  ["channelType", (value) => value === "temporary" || value === "semiPermanent" || value === "permanent"],
  // The default flag moves to another channel, it is never taken away.
  ["makeDefault", (value) => value === true],
  ["maxClients", (value) => value === null || isInteger(value, 0, MAX_I32)],
  ["neededTalkPower", (value) => isInteger(value, 0, MAX_I32)],
  ["neededJoinPower", (value) => isInteger(value, 0, MAX_I32)],
]);

const given = (payload: Payload): string[] => [...SETTINGS.keys()].filter((key) => payload[key] !== undefined);
const settingsValid = (payload: Payload): boolean => given(payload).every((key) => SETTINGS.get(key)?.(payload[key]) === true);

const RULES = new Map<string, (payload: Payload) => ProtocolError | undefined>([
  [
    "createChannel",
    (payload) => {
      if (!isOptionalId(payload.parentId) || !isOptionalId(payload.order)) return INVALID_ID;
      // The join power is a permission of the channel, which has no id before it exists.
      const complete = payload.name !== undefined && payload.neededJoinPower === undefined;
      return complete && settingsValid(payload) ? undefined : INVALID_REQUEST;
    },
  ],
  [
    "editChannel",
    (payload) => {
      if (!isId(payload.channelId)) return INVALID_ID;
      // An empty channel that turns temporary is deleted at once, so no edit asks for that.
      const sound = given(payload).length > 0 && payload.channelType !== "temporary";
      return sound && settingsValid(payload) ? undefined : INVALID_REQUEST;
    },
  ],
  ["moveChannel", (payload) => (isId(payload.channelId) && isId(payload.parentId) && isOptionalId(payload.order) ? undefined : INVALID_ID)],
  ["deleteChannel", (payload) => (isId(payload.channelId) ? undefined : INVALID_ID)],
  ["getChannelDetails", (payload) => (isId(payload.channelId) ? undefined : INVALID_ID)],
]);

export const CHANNEL_COMMAND_TYPES: readonly string[] = [...RULES.keys()];

/** The checks of the channel commands, undefined for another command or a well-formed one. */
export function channelCommandError(type: string, payload: Payload): ProtocolError | undefined {
  return RULES.get(type)?.(payload);
}
