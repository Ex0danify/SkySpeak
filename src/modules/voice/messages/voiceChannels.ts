import type { ChannelSettings, ClientCommand, ClientCommandPayloads, CommandOf, MessageCode, SendFrame } from "../../../protocol/index.js";
import { isRecord } from "../../../shared/typeGuards.js";
import type { TSChannelSettings, TSChannelType } from "../../teamspeak/index.js";
import type { WebClientEntry } from "../voiceTypes.js";
import { CHANNEL_COMMAND_CHECKS, type ChannelCommandType } from "./voiceChannelProtocol.js";

type ChannelCommand = CommandOf<ChannelCommandType>;

export const isChannelCommand = (command: ClientCommand): command is ChannelCommand => Object.hasOwn(CHANNEL_COMMAND_CHECKS, command.type);

type Refusal = { code: MessageCode; message: string };

const NOT_FOUND: Refusal = { code: "CHANNEL_NOT_FOUND", message: "Target channel is unavailable" };
const INTO_ITSELF: Refusal = { code: "CHANNEL_MOVE_INTO_ITSELF", message: "A channel cannot move below itself" };

/** Server refusals that say what is wrong with the request itself, by error id. Everything else is classified as usual. */
const SERVER_REFUSALS = new Map<number, Refusal>([
  [771, { code: "CHANNEL_NAME_IN_USE", message: "A channel with this name already exists there" }],
  [774, { code: "CHANNEL_DEFAULT_NOT_PERMANENT", message: "The default channel must be permanent" }],
  [775, { code: "CHANNEL_SETTINGS_CONFLICT", message: "The server refuses this combination of channel settings" }],
  [776, { code: "CHANNEL_PARENT_NOT_PERMANENT", message: "A permanent channel cannot sit below one that is not" }],
  [1541, { code: "CHANNEL_NAME_TOO_LONG", message: "The channel name is too long" }],
]);

/** One channel of the tree the browser was sent last. */
interface KnownChannel {
  id: string;
  parentID: string;
  occupied: boolean;
}

/** What every channel command works with. */
interface ChannelRequest {
  requestId: string | undefined;
  known: Map<string, KnownChannel>;
  channels: ReturnType<WebClientEntry["tsClient"]["channels"]>;
  refuse: (refusal: Refusal) => false;
  send: SendFrame;
}

function knownChannels(entry: WebClientEntry): Map<string, KnownChannel> {
  const known = new Map<string, KnownChannel>();
  for (const channel of entry.channelTree) {
    known.set(channel.id, { id: channel.id, parentID: channel.parentID, occupied: Boolean(channel.members?.length) });
  }
  return known;
}

/** The channel and everything below it. */
function subtree(known: Map<string, KnownChannel>, rootId: string): KnownChannel[] {
  const found: KnownChannel[] = [];
  const visit = (id: string) => {
    const channel = known.get(id);
    if (!channel || found.includes(channel)) return;
    found.push(channel);
    for (const child of known.values()) if (child.parentID === id) visit(child.id);
  };
  visit(rootId);
  return found;
}

function settingsOf(payload: ChannelSettings): TSChannelSettings {
  const { name, password, codec, codecQuality, channelType, makeDefault, maxClients, neededTalkPower } = payload;
  return {
    ...(typeof name === "string" ? { name } : {}),
    ...(typeof password === "string" ? { password } : {}),
    ...(typeof codec === "number" ? { codec } : {}),
    ...(typeof codecQuality === "number" ? { codecQuality } : {}),
    ...(typeof channelType === "string" ? { type: channelType as TSChannelType } : {}),
    ...(makeDefault === true ? { makeDefault } : {}),
    ...(typeof maxClients === "number" || maxClients === null ? { maxClients } : {}),
    ...(typeof neededTalkPower === "number" ? { neededTalkPower } : {}),
  };
}

/** "0", the top level or the first place, needs no channel behind it. */
const reachable = (known: Map<string, KnownChannel>, id: string): boolean => id === "0" || known.has(id);

/** The sibling to sit below, the first place when the request names none. */
const orderOf = (payload: { order?: string }): string => payload.order ?? "0";

async function create({ known, channels, refuse }: ChannelRequest, payload: ClientCommandPayloads["createChannel"]): Promise<boolean> {
  const parentId = payload.parentId ?? "0";
  if (!reachable(known, parentId) || !reachable(known, orderOf(payload))) return refuse(NOT_FOUND);
  // Without a place the server puts a new channel behind its siblings, so the first place has to be named too.
  const place = payload.order === undefined ? {} : { order: BigInt(payload.order) };
  await channels.create({ ...settingsOf(payload), name: payload.name, ...place }, BigInt(parentId));
  return true;
}

async function edit({ channels }: ChannelRequest, channel: KnownChannel, payload: ClientCommandPayloads["editChannel"]): Promise<boolean> {
  const id = BigInt(channel.id);
  const settings = settingsOf(payload);
  // A permission of the channel, no property, so it takes a command of its own. It goes first: the server refuses it by a
  // power it does not report, and a refusal then leaves the other settings untouched.
  if (typeof payload.neededJoinPower === "number") await channels.setJoinPower(id, payload.neededJoinPower);
  if (Object.keys(settings).length > 0) await channels.edit(id, settings);
  return true;
}

async function move(
  { known, channels, refuse }: ChannelRequest,
  channel: KnownChannel,
  payload: ClientCommandPayloads["moveChannel"],
): Promise<boolean> {
  const { parentId } = payload;
  const order = orderOf(payload);
  if (!reachable(known, parentId) || !reachable(known, order)) return refuse(NOT_FOUND);
  if (subtree(known, channel.id).some((below) => below.id === parentId)) return refuse(INTO_ITSELF);
  // The server has one command for a new parent and another for a new place among the same siblings.
  if (parentId === channel.parentID) await channels.reorder(BigInt(channel.id), BigInt(order));
  else await channels.move(BigInt(channel.id), BigInt(parentId), BigInt(order));
  return true;
}

async function remove({ known, channels }: ChannelRequest, channel: KnownChannel): Promise<boolean> {
  // Unforced, the server would delete the empty part of an occupied tree and report success.
  const occupied = subtree(known, channel.id).some((below) => below.occupied);
  await channels.delete(BigInt(channel.id), occupied);
  return true;
}

async function details({ channels, refuse, send, requestId }: ChannelRequest, channel: KnownChannel): Promise<boolean> {
  const found = await channels.details(BigInt(channel.id));
  if (!found) return refuse(NOT_FOUND);
  send({ type: "channelDetails", requestId, channelId: channel.id, details: found });
  return false;
}

async function run(command: ChannelCommand, request: ChannelRequest): Promise<boolean> {
  if (command.type === "createChannel") return create(request, command.payload);
  const channel = request.known.get(command.payload.channelId);
  if (!channel) return request.refuse(NOT_FOUND);
  switch (command.type) {
    case "editChannel":
      return edit(request, channel, command.payload);
    case "moveChannel":
      return move(request, channel, command.payload);
    case "deleteChannel":
      return remove(request, channel);
    case "getChannelDetails":
      return details(request, channel);
  }
}

/**
 * Creates, edits, moves or deletes a channel, or reads one for the editor, after checking the request against the tree
 * the gateway knows. Whether the session may is the server's call. Returns false when it already answered itself, with
 * an error or with the details that were asked for.
 */
export async function runChannelCommand(entry: WebClientEntry, command: ChannelCommand, send: SendFrame): Promise<boolean> {
  const refuse = ({ code, message }: Refusal): false => {
    send({ type: "error", requestId: command.requestId, error: { code, message, recoverable: false } });
    return false;
  };
  const request: ChannelRequest = {
    requestId: command.requestId,
    known: knownChannels(entry),
    channels: entry.tsClient.channels(),
    refuse,
    send,
  };
  try {
    return await run(command, request);
  } catch (error: unknown) {
    const refusal = isRecord(error) && typeof error.id === "number" ? SERVER_REFUSALS.get(error.id) : undefined;
    if (!refusal) throw error;
    return refuse(refusal);
  }
}
