import type { CommandOf, SendFrame } from "../../../protocol/index.js";
import { classifyOperationError, commandRefusal, sendOperationFailure } from "../../room/index.js";
import type { WebClientEntry } from "../voiceTypes.js";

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
