import type { TSClientEvents } from "../../teamspeak/index.js";
import type { VoiceConnection } from "../voiceTypes.js";
import { refreshDirectory, type VoiceDirectoryDeps } from "./voiceDirectory.js";
import { scheduleMemberAvatarRefresh } from "./voiceMemberAvatars.js";
import { addServerEvent } from "./voiceServerEvents.js";

type EventInfo<K extends keyof TSClientEvents> = TSClientEvents[K][0];

/** Follows the clients on the server, call it before connect() and after registerVoiceDirectory. */
export function registerMemberChanges(ctx: VoiceConnection, deps: VoiceDirectoryDeps): void {
  ctx.tsClient.on("clientEnter", (info) => onClientEnter(ctx, info));
  ctx.tsClient.on("clientLeave", (info) => onClientLeave(ctx, deps, info));
  ctx.tsClient.on("clientMoved", (info) => onClientMoved(ctx, deps, info));
  ctx.tsClient.on("clientUpdated", (info) => onClientUpdated(ctx, deps, info));
}

function browserHasState(ctx: VoiceConnection): boolean {
  return ctx.state.tsReady && ctx.state.initialStateSent;
}

function channelRef(id: bigint | undefined): { channelId?: string } {
  return id === undefined || id === 0n ? {} : { channelId: String(id) };
}

function onClientEnter(ctx: VoiceConnection, info: EventInfo<"clientEnter">): void {
  const selfId = ctx.tsClient.getClientId();
  const wasKnown = ctx.entry.members.has(info.id);
  ctx.directory.applyClientEnter(info);
  refreshDirectory(ctx);
  if (!browserHasState(ctx)) return;
  ctx.send({ type: "channelList", channels: ctx.entry.channelTree });
  if (!wasKnown) ctx.send({ type: "memberEnter", id: info.id, nickname: info.nickname, uid: info.uid, isSelf: info.id === selfId });
  if (!wasKnown && info.id !== selfId)
    addServerEvent(ctx, "joined", `${info.nickname || "Unknown user"} joined the server`, {
      nickname: info.nickname,
      ...channelRef(info.channelId),
    });
  scheduleMemberAvatarRefresh(ctx);
}

function onClientLeave(ctx: VoiceConnection, deps: VoiceDirectoryDeps, info: EventInfo<"clientLeave">): void {
  deps.reconcileNativeScreenShareAfterClientLeave(ctx.entry, info.id);
  const wasKnown = ctx.entry.members.has(info.id);
  const leavingMember = ctx.entry.members.get(info.id);
  const leftFrom = ctx.directory.getClientChannelId(info.id);
  ctx.entry.webrtc?.mixer.removeSpeaker(info.id);
  ctx.directory.applyClientLeave(info.id);
  refreshDirectory(ctx);
  if (!browserHasState(ctx) || !wasKnown) return;
  ctx.send({ type: "memberLeave", id: info.id });
  ctx.send({ type: "channelList", channels: ctx.entry.channelTree });
  if (info.id !== ctx.tsClient.getClientId())
    addServerEvent(ctx, "left", `${leavingMember?.nickname || "A user"} left the server`, {
      nickname: leavingMember?.nickname,
      ...channelRef(leftFrom),
    });
}

function onClientMoved(ctx: VoiceConnection, deps: VoiceDirectoryDeps, info: EventInfo<"clientMoved">): void {
  if (info.targetChannelId === undefined || info.targetChannelId === 0n) return;
  deps.reconcileScreenShareAfterClientMove(ctx.entry, info.id, info.targetChannelId);
  const movedMember = ctx.entry.members.get(info.id);
  const movedFrom = ctx.directory.getClientChannelId(info.id);
  ctx.directory.applyClientMoved(info.id, info.targetChannelId);
  refreshDirectory(ctx);
  if (!browserHasState(ctx)) return;
  ctx.send({ type: "channelList", channels: ctx.entry.channelTree });
  const channelName = ctx.entry.channelTree.find((channel) => channel.id === String(info.targetChannelId))?.name;
  const target = { ...channelRef(info.targetChannelId), ...(channelName === undefined ? {} : { channelName }) };
  if (info.id === ctx.tsClient.getClientId()) {
    addServerEvent(ctx, "selfMoved", `You moved to ${channelName || "another channel"}`, target);
    return;
  }
  addServerEvent(ctx, "moved", `${movedMember?.nickname || "A user"} moved to another channel`, {
    nickname: movedMember?.nickname,
    ...(movedFrom === undefined ? {} : { fromChannelId: String(movedFrom) }),
    ...target,
  });
}

function onClientUpdated(ctx: VoiceConnection, deps: VoiceDirectoryDeps, info: EventInfo<"clientUpdated">): void {
  const selfId = ctx.tsClient.getClientId();
  const previousNickname = ctx.entry.members.get(info.id)?.nickname;
  const wasStreaming = ctx.entry.members.get(info.id)?.streaming === true;
  ctx.directory.applyClientUpdated(info);
  refreshDirectory(ctx);
  const member = ctx.entry.members.get(info.id);
  if (wasStreaming && member?.streaming !== true) deps.reconcileNativeScreenShareAfterStreamingEnded(ctx.entry, info.id);
  const renamed = previousNickname !== undefined && member !== undefined && member.nickname !== previousNickname;
  // Also covers a rename by someone else, which would otherwise leave the name stale after a reconnect.
  if (renamed && info.id === selfId) ctx.entry.nickname = member.nickname;
  if (!browserHasState(ctx)) return;
  ctx.send({ type: "channelList", channels: ctx.entry.channelTree });
  if (renamed) announceRename(ctx, info.id, previousNickname);
}

function announceRename(ctx: VoiceConnection, clientId: number, previousNickname: string): void {
  const member = ctx.entry.members.get(clientId);
  if (!member) return;
  ctx.send({
    type: "memberUpdate",
    id: member.id,
    uid: member.uid,
    nickname: member.nickname,
    ...(member.nickname ? {} : { unnamed: true }),
  });
  if (clientId !== ctx.tsClient.getClientId())
    addServerEvent(ctx, "renamed", `${previousNickname || "A user"} is now called ${member.nickname || "an unnamed user"}`, {
      nickname: member.nickname,
      previousNickname,
    });
}
