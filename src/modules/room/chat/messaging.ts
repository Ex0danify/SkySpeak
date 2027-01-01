import type { CommandOf, SendFrame } from "../../../protocol/index.js";
import type { RoomSession } from "../roomSession.js";
import { commandRefusal } from "../refusal.js";

export async function sendChannelMessage(session: RoomSession, command: CommandOf<"sendTextMessage">): Promise<boolean> {
  const message = command.payload.message.trim();
  if (message) await session.tsClient.sendTextMessage("channel", message, session.tsClient.getChannelId());
  return true;
}

export async function sendServerMessage(session: RoomSession, command: CommandOf<"sendServerMessage">): Promise<boolean> {
  const message = command.payload.message.trim();
  if (message) await session.tsClient.sendTextMessage("server", message);
  return true;
}

export async function sendPrivateMessage(
  session: RoomSession,
  command: CommandOf<"sendPrivateMessage">,
  send: SendFrame,
): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId } = command.payload;
  if (!session.members.has(clientId)) return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
  const message = command.payload.message.trim();
  if (message) await session.tsClient.sendTextMessage("private", message, BigInt(clientId));
  return true;
}

export async function pokeClient(session: RoomSession, command: CommandOf<"poke">, send: SendFrame): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId } = command.payload;
  if (!session.members.has(clientId)) return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
  await session.tsClient.poke(clientId, command.payload.message.trim());
  return true;
}
