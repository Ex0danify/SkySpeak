import { MAX_CHANNEL_NAME_LENGTH, MAX_CHANNEL_PASSWORD_LENGTH, MAX_I32 } from "../../../protocol/index.js";
import { VoiceCodec } from "../../teamspeak/index.js";
import {
  INVALID_CHANNEL_ID,
  INVALID_CHANNEL_PASSWORD,
  isChannelId,
  isPassword,
  refusal,
  unless,
  type Check,
  type Payload,
} from "../../../shared/payloadChecks.js";

const INVALID_REQUEST = refusal("INVALID_CHANNEL_REQUEST", "Channel request is invalid");

const isOptionalId = (value: unknown): boolean => value === undefined || isChannelId(value);
const isInteger = (value: unknown, min: number, max: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** The settings a channel is created with or changed to, each with its check. A key that is absent is left alone. */
const SETTINGS = new Map<string, (value: unknown) => boolean>([
  ["name", (value) => typeof value === "string" && value.trim().length > 0 && value.length <= MAX_CHANNEL_NAME_LENGTH],
  ["password", (value) => typeof value === "string" && value.length <= MAX_CHANNEL_PASSWORD_LENGTH],
  // TeamSpeak 6 takes Opus voice and Opus music only.
  ["codec", (value) => value === VoiceCodec.opusVoice || value === VoiceCodec.opusMusic],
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

export type ChannelCommandType = "createChannel" | "editChannel" | "moveChannel" | "deleteChannel" | "getChannelDetails";

/** The checks of the channel commands, undefined for a well-formed one. */
export const CHANNEL_CHECKS = {
  switchChannel: (p) => unless(isChannelId(p.channelId), INVALID_CHANNEL_ID) ?? unless(isPassword(p.password), INVALID_CHANNEL_PASSWORD),
  createChannel: (payload) => {
    if (!isOptionalId(payload.parentId) || !isOptionalId(payload.order)) return INVALID_CHANNEL_ID;
    // The join power is a permission of the channel, which has no id before it exists.
    const complete = payload.name !== undefined && payload.neededJoinPower === undefined;
    return complete && settingsValid(payload) ? undefined : INVALID_REQUEST;
  },
  editChannel: (payload) => {
    if (!isChannelId(payload.channelId)) return INVALID_CHANNEL_ID;
    // An empty channel that turns temporary is deleted at once, so no edit asks for that.
    const sound = given(payload).length > 0 && payload.channelType !== "temporary";
    return sound && settingsValid(payload) ? undefined : INVALID_REQUEST;
  },
  moveChannel: (payload) =>
    isChannelId(payload.channelId) && isChannelId(payload.parentId) && isOptionalId(payload.order) ? undefined : INVALID_CHANNEL_ID,
  deleteChannel: (payload) => (isChannelId(payload.channelId) ? undefined : INVALID_CHANNEL_ID),
  getChannelDetails: (payload) => (isChannelId(payload.channelId) ? undefined : INVALID_CHANNEL_ID),
} satisfies Record<string, Check>;
