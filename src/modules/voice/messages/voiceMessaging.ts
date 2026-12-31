import type { CommandOf, SendFrame } from "../../../protocol/index.js";
import type { WebClientEntry } from "../voiceTypes.js";
import { commandRefusal } from "../../room/index.js";

export async function sendChannelMessage(entry: WebClientEntry, command: CommandOf<"sendTextMessage">): Promise<boolean> {
  const message = command.payload.message.trim();
  if (message) await entry.tsClient.sendTextMessage("channel", message, entry.tsClient.getChannelId());
  return true;
}

export async function sendServerMessage(entry: WebClientEntry, command: CommandOf<"sendServerMessage">): Promise<boolean> {
  const message = command.payload.message.trim();
  if (message) await entry.tsClient.sendTextMessage("server", message);
  return true;
}

export async function sendPrivateMessage(
  entry: WebClientEntry,
  command: CommandOf<"sendPrivateMessage">,
  send: SendFrame,
): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId } = command.payload;
  if (!entry.members.has(clientId)) return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
  const message = command.payload.message.trim();
  if (message) await entry.tsClient.sendTextMessage("private", message, BigInt(clientId));
  return true;
}

export async function pokeClient(entry: WebClientEntry, command: CommandOf<"poke">, send: SendFrame): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId } = command.payload;
  if (!entry.members.has(clientId)) return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
  await entry.tsClient.poke(clientId, command.payload.message.trim());
  return true;
}
