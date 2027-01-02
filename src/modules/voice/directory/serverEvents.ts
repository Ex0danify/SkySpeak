import { randomBytes } from "node:crypto";
import type { MessageParams, ServerEvent, WireChannel } from "../../../protocol/index.js";
import type { VoiceConnection } from "../voiceTypes.js";

type EventExtra = Partial<Pick<ServerEvent, "nickname" | "previousNickname" | "channelName" | "channelId" | "fromChannelId">>;

function eventParams(extra: EventExtra): { params?: MessageParams } {
  const params: MessageParams = {};
  if (extra.nickname) params.nickname = extra.nickname;
  if (extra.previousNickname) params.previousNickname = extra.previousNickname;
  if (extra.channelName !== undefined) params.channelName = extra.channelName;
  return Object.keys(params).length ? { params } : {};
}

export function addServerEvent(ctx: VoiceConnection, kind: ServerEvent["kind"], message: string, extra: EventExtra = {}) {
  const event: ServerEvent = {
    id: `event-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`,
    kind,
    message,
    ...extra,
    ...eventParams(extra),
    timestamp: Date.now(),
  };
  ctx.entry.eventLog.push(event);
  if (ctx.entry.eventLog.length > 200) ctx.entry.eventLog.splice(0, ctx.entry.eventLog.length - 200);
  if (ctx.state.initialStateSent) ctx.send({ type: "serverEvent", event });
}

export function trackChannelEvents(ctx: VoiceConnection, previous: WireChannel[], next: WireChannel[]) {
  if (!ctx.state.initialStateSent) return;
  const before = new Map(previous.map((channel) => [channel.id, channel]));
  const after = new Map(next.map((channel) => [channel.id, channel]));
  for (const channel of after.values()) {
    if (!before.has(channel.id))
      addServerEvent(ctx, "channelCreated", `Channel "${channel.name}" was created`, { channelName: channel.name });
    else if (before.get(channel.id)?.name !== channel.name)
      addServerEvent(ctx, "channelRenamed", `Channel was renamed to "${channel.name}"`, { channelName: channel.name });
  }
  for (const channel of before.values())
    if (!after.has(channel.id))
      addServerEvent(ctx, "channelDeleted", `Channel "${channel.name}" was deleted`, { channelName: channel.name });
}
