import type { CommandOf, SendFrame } from "../../../protocol/index.js";
import { classifyOperationError } from "../session/voiceFailures.js";
import type { WebClientEntry } from "../voiceTypes.js";
import { commandRefusal, sendOperationFailure } from "./voiceRefusal.js";

/** Answers with `channelSwitched` instead of `commandCompleted`, so it always returns false. */
export async function switchOwnChannel(entry: WebClientEntry, command: CommandOf<"switchChannel">, send: SendFrame): Promise<boolean> {
  const { channelId } = command.payload;
  const channelPassword = command.payload.password ?? "";
  const refuse = commandRefusal(command, send);
  // A channel that is not in the tree is gone (or was never visible): say so, do not ask for a password.
  if (!entry.channelTree.some((channel) => channel.id === channelId)) {
    return refuse("CHANNEL_NOT_FOUND", "Target channel is unavailable");
  }
  try {
    await entry.tsClient.switchChannel(BigInt(channelId), channelPassword || undefined);
  } catch (error: unknown) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    if (/already member/i.test(rawMessage)) {
      send({ type: "channelSwitched", requestId: command.requestId, channelId });
      return false;
    }
    const failure = classifyOperationError(error, "CHANNEL_SWITCH_FAILED", "Channel switch failed", (id) =>
      entry.tsClient.permissionName(id),
    );
    sendOperationFailure(command, send, failure);
    return false;
  }
  send({ type: "channelSwitched", requestId: command.requestId, channelId });
  send({ type: "channelList", channels: entry.channelTree });
  return false;
}

export async function moveOtherClient(entry: WebClientEntry, command: CommandOf<"moveClient">, send: SendFrame): Promise<boolean> {
  const refuse = commandRefusal(command, send);
  const { clientId, channelId } = command.payload;
  if (clientId === entry.tsClient.getClientId()) return refuse("CANNOT_MOVE_SELF", "You cannot move your own client");
  if (!entry.members.has(clientId)) return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
  if (!entry.channelTree.some((channel) => channel.id === channelId)) {
    return refuse("CHANNEL_NOT_FOUND", "Target channel is unavailable");
  }
  // TS checks i_client_move_power against the target's needed power inside clientmove, so forward the
  // command and don't duplicate that policy. Moving another client is an admin op, no channel password.
  await entry.tsClient.moveClient(clientId, BigInt(channelId));
  return true;
}
