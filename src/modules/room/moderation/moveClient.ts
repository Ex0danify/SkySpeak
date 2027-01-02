import type { CommandOf, SendFrame } from "../../../protocol/index.js";
import { commandRefusal } from "../refusal.js";
import type { RoomSession } from "../roomSession.js";

export async function moveOtherClient(session: RoomSession, command: CommandOf<"moveClient">, send: SendFrame): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId, channelId } = command.payload;
  if (clientId === session.tsClient.getClientId()) return refuse("CANNOT_MOVE_SELF", "You cannot move your own client");
  if (!session.members.has(clientId)) return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
  if (!session.channelTree.some((channel) => channel.id === channelId)) {
    return refuse("CHANNEL_NOT_FOUND", "Target channel is unavailable");
  }
  // TS checks i_client_move_power against the target's needed power inside clientmove, so forward the
  // command and don't duplicate that policy. Moving another client is an admin op, no channel password.
  await session.tsClient.moveClient(clientId, BigInt(channelId));
  return true;
}
