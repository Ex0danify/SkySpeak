import type { VoiceConnection, WebClientEntry } from "../voiceTypes.js";
import { syncTalkState } from "../selfActivity.js";
import { pruneWhisperTargets, whisperTargetsFrame } from "../whisper.js";
import { mapChannelTree, memberGroups, normalizeDirectorySnapshot } from "./voiceDirectoryView.js";
import { scheduleMemberAvatarRefresh } from "./voiceMemberAvatars.js";
import { trackChannelEvents } from "./voiceServerEvents.js";

export interface VoiceDirectoryDeps {
  sendInitialState(ctx: VoiceConnection): void;
  reconcileScreenShareAfterClientMove(entry: WebClientEntry, clientId: number, targetChannelId: bigint): void;
  reconcileNativeScreenShareAfterClientLeave(entry: WebClientEntry, clientId: number): void;
  reconcileNativeScreenShareAfterStreamingEnded(entry: WebClientEntry, clientId: number): void;
}

/**
 * Registers the snapshot listener, call it before connect(). Welcome-flow events are queued by
 * DirectorySynchronizer until its snapshot sets the baseline.
 */
export function registerVoiceDirectory(ctx: VoiceConnection, deps: VoiceDirectoryDeps): void {
  ctx.tsClient.on("directorySnapshot", (snapshot) => {
    const previousChannels = ctx.entry.channelTree;
    ctx.directory.applySnapshot(snapshot);
    refreshDirectory(ctx);
    trackChannelEvents(ctx, previousChannels, ctx.entry.channelTree);
    deps.sendInitialState(ctx);
    if (ctx.state.tsReady && ctx.state.initialStateSent) ctx.send({ type: "channelList", channels: ctx.entry.channelTree });
    scheduleMemberAvatarRefresh(ctx);
  });
}

export function refreshDirectory(ctx: VoiceConnection) {
  const snapshot = ctx.directory.getSnapshot();
  if (!snapshot) return;
  const selfId = ctx.tsClient.getClientId();
  const normalizedSnapshot = normalizeDirectorySnapshot(snapshot, selfId, ctx.tsClient.getChannelId(), ctx.entry.nickname, ctx.channelName);
  ctx.entry.channelTree = mapChannelTree(normalizedSnapshot, ctx.entry.icons.avatars);
  ctx.entry.members.clear();
  for (const client of normalizedSnapshot.clients) {
    const avatar = client.uid ? ctx.entry.icons.avatars.get(client.uid) : undefined;
    ctx.entry.members.set(client.id, {
      id: client.id,
      nickname: client.nickname,
      uid: client.uid,
      ...(avatar ? { avatar } : {}),
      away: client.away,
      awayMessage: client.awayMessage,
      inputMuted: client.inputMuted,
      outputMuted: client.outputMuted,
      channelCommander: client.channelCommander,
      streaming: client.streaming,
      ...memberGroups(client),
    });
  }
  const { whisper, members } = ctx.entry;
  const lostTargets = pruneWhisperTargets(whisper, (clientId) => clientId !== selfId && members.has(clientId));
  if (lostTargets && ctx.state.initialStateSent) {
    const sorted = [...whisper.targetIds].sort((a, b) => a - b);
    ctx.send(whisperTargetsFrame(whisper, sorted));
  }
  syncTalkState(ctx);
}
