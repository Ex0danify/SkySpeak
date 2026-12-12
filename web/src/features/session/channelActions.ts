import type { ClientCommandPayloads, ClientCommandType } from "@protocol";
import type { ChannelDetails, ChannelSettings, ChannelType } from "@/features/session/sessionTypes";

type Request = <K extends ClientCommandType>(type: K, payload: ClientCommandPayloads[K]) => Promise<unknown>;

const TYPES: readonly ChannelType[] = ["temporary", "semiPermanent", "permanent"];
const integer = (value: unknown, fallback: number): number => (Number.isInteger(value) ? (value as number) : fallback);

/** The gateway's answer as the editor reads it. A field it left out takes the server's default. */
export function readChannelDetails(value: unknown): ChannelDetails {
  const details = (typeof value === "object" && value !== null ? value : {}) as Partial<Record<keyof ChannelDetails, unknown>>;
  return {
    type: TYPES.find((type) => type === details.type) ?? "permanent",
    isDefault: details.isDefault === true,
    hasPassword: details.hasPassword === true,
    codec: integer(details.codec, 4),
    codecQuality: integer(details.codecQuality, 5),
    maxClients: details.maxClients === null ? null : integer(details.maxClients, 0),
    neededTalkPower: integer(details.neededTalkPower, 0),
    neededJoinPower: details.neededJoinPower === null ? null : integer(details.neededJoinPower, 0),
  };
}

/** What changes the channel tree. Whether the session may is the server's call, its refusal rejects. */
export function createChannelActions(request: Request) {
  const run = <K extends ClientCommandType>(type: K, payload: ClientCommandPayloads[K]): Promise<void> =>
    request(type, payload).then(() => undefined);
  return {
    /** `order` is the sibling to sit below, the first place without one. */
    createChannel: (
      settings: Omit<ClientCommandPayloads["createChannel"], "parentId" | "order">,
      place: { parentId?: string; order?: string } = {},
    ) => run("createChannel", { ...settings, ...place }),
    editChannel: (channelId: string, settings: ChannelSettings) => run("editChannel", { channelId, ...settings }),
    /** To the parent, "0" for the top level, below the sibling `order` or first. The same parent reorders. */
    moveChannel: (channelId: string, parentId: string, order = "0") => run("moveChannel", { channelId, parentId, order }),
    /** Takes the subchannels along. People inside land in the default channel. */
    deleteChannel: (channelId: string) => run("deleteChannel", { channelId }),
    getChannelDetails: (channelId: string) => request("getChannelDetails", { channelId }).then(readChannelDetails),
  };
}
