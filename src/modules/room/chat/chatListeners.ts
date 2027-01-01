import type { SendFrame } from "../../../protocol/index.js";
import { TextMessageTarget, type TSClient } from "../../teamspeak/index.js";

/** What the chat listeners need from a session. The event log belongs to the caller. */
export interface ChatFeed {
  tsClient: Pick<TSClient, "on" | "getChannelId">;
  send: SendFrame;
  addServerEvent(kind: "poke", message: string, params: { nickname: string }): void;
}

/** Registers the chat and poke listeners, call it before connect(). */
export function registerChatListeners(feed: ChatFeed): void {
  feed.tsClient.on("textMessage", (message) => {
    const scope =
      message.targetMode === TextMessageTarget.client ? "private" : message.targetMode === TextMessageTarget.channel ? "channel" : "server";
    const targetId = message.targetId ?? 0n;
    // Channel notifications omit target and the SDK reports 0. Bind the message to this session's
    // current channel so it cannot leak into another one after a later switch.
    const effectiveTargetId = scope === "channel" && targetId === 0n ? feed.tsClient.getChannelId() : targetId;
    feed.send({
      type: "chatMessage",
      scope,
      ...(effectiveTargetId !== 0n ? { targetId: String(effectiveTargetId) } : {}),
      senderUid: message.invokerUid,
      timestamp: Date.now(),
      invokerName: message.invokerName,
      invokerId: message.invokerId,
      message: message.message,
    });
  });

  feed.tsClient.on("poked", (event) => {
    feed.send({
      type: "pokeReceived",
      invokerId: event.invokerId,
      invokerUid: event.invokerUid,
      invokerName: event.invokerName,
      message: event.message,
      timestamp: Date.now(),
    });
    feed.addServerEvent("poke", `${event.invokerName || "A user"} poked you`, { nickname: event.invokerName });
  });
}
