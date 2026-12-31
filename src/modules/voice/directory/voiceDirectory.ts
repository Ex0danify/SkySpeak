import type { VoiceConnection, WebClientEntry } from "../voiceTypes.js";
import { syncTalkState } from "../selfActivity.js";
import { pruneWhisperTargets, whisperTargetsFrame } from "../whisper.js";
import { avatarDataUrl, mapChannelTree, memberGroups, normalizeDirectorySnapshot } from "./voiceDirectoryView.js";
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

export function scheduleMemberAvatarRefresh(ctx: VoiceConnection, delayMs = 0): void {
  if (!ctx.entry.isAlive || ctx.state.avatarRefreshTimer) return;
  ctx.state.avatarRefreshTimer = setTimeout(() => {
    ctx.state.avatarRefreshTimer = null;
    void refreshMemberAvatars(ctx);
  }, delayMs);
  ctx.state.avatarRefreshTimer.unref?.();
}

async function refreshMemberAvatars(ctx: VoiceConnection): Promise<void> {
  if (!ctx.entry.isAlive || !ctx.state.tsReady || ctx.session.state !== "connected" || ctx.state.avatarRefreshRunning) return;
  ctx.state.avatarRefreshRunning = true;
  try {
    const candidates = [...ctx.entry.members.values()]
      .filter((member) => member.uid && !ctx.entry.icons.avatars.has(member.uid) && !ctx.avatarRequests.has(member.uid))
      .slice(0, 50);
    for (const member of candidates) {
      if (!ctx.entry.isAlive || !member.uid) return;
      ctx.avatarRequests.add(member.uid);
      try {
        const loaded = await ctx.tsClient.getClientAvatar(member.id, member.uid);
        const avatar = loaded ? avatarDataUrl(loaded.data) : null;
        ctx.entry.icons.avatars.set(member.uid, avatar);
        const current = ctx.entry.members.get(member.id);
        if (current && current.uid === member.uid && avatar) {
          current.avatar = avatar;
          ctx.send({ type: "memberAvatar", id: member.id, uid: member.uid, avatar });
        }
      } catch (error: unknown) {
        // Avatars are optional, a permission or file-transfer failure must never affect joining, updates or voice.
        ctx.entry.icons.avatars.set(member.uid, null);
        ctx.logger.debug(
          {
            entryId: ctx.entry.id,
            clientId: member.id,
            uid: member.uid,
            err: error,
          },
          "TeamSpeak client avatar unavailable",
        );
      } finally {
        ctx.avatarRequests.delete(member.uid);
      }
    }
  } finally {
    ctx.state.avatarRefreshRunning = false;
    if (
      ctx.entry.isAlive &&
      ctx.state.tsReady &&
      ctx.session.state === "connected" &&
      [...ctx.entry.members.values()].some((member) => member.uid && !ctx.entry.icons.avatars.has(member.uid))
    ) {
      scheduleMemberAvatarRefresh(ctx, 250);
    }
  }
}
