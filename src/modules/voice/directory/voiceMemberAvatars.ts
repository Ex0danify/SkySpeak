import type { VoiceConnection } from "../voiceTypes.js";
import { avatarDataUrl } from "./voiceDirectoryView.js";

export function scheduleMemberAvatarRefresh(ctx: VoiceConnection, delayMs = 0): void {
  if (!ctx.entry.isAlive || ctx.state.avatarRefreshTimer) return;
  ctx.state.avatarRefreshTimer = setTimeout(() => {
    ctx.state.avatarRefreshTimer = null;
    void refreshMemberAvatars(ctx);
  }, delayMs);
  ctx.state.avatarRefreshTimer.unref?.();
}

function canRefresh(ctx: VoiceConnection): boolean {
  return ctx.entry.isAlive && ctx.state.tsReady && ctx.session.state === "connected";
}

function lacksAvatar(ctx: VoiceConnection, uid: string): boolean {
  return uid !== "" && !ctx.entry.icons.avatars.has(uid);
}

async function refreshMemberAvatars(ctx: VoiceConnection): Promise<void> {
  if (!canRefresh(ctx) || ctx.state.avatarRefreshRunning) return;
  ctx.state.avatarRefreshRunning = true;
  try {
    const candidates = [...ctx.entry.members.values()]
      .filter((member) => lacksAvatar(ctx, member.uid) && !ctx.avatarRequests.has(member.uid))
      .slice(0, 50);
    for (const member of candidates) {
      if (!ctx.entry.isAlive) return;
      await loadMemberAvatar(ctx, member.id, member.uid);
    }
  } finally {
    ctx.state.avatarRefreshRunning = false;
    if (canRefresh(ctx) && [...ctx.entry.members.values()].some((member) => lacksAvatar(ctx, member.uid))) {
      scheduleMemberAvatarRefresh(ctx, 250);
    }
  }
}

async function loadMemberAvatar(ctx: VoiceConnection, clientId: number, uid: string): Promise<void> {
  ctx.avatarRequests.add(uid);
  try {
    const loaded = await ctx.tsClient.getClientAvatar(clientId, uid);
    const avatar = loaded ? avatarDataUrl(loaded.data) : null;
    ctx.entry.icons.avatars.set(uid, avatar);
    const current = ctx.entry.members.get(clientId);
    if (current?.uid === uid && avatar) {
      current.avatar = avatar;
      ctx.send({ type: "memberAvatar", id: clientId, uid, avatar });
    }
  } catch (error: unknown) {
    // Avatars are optional, a permission or file-transfer failure must never affect joining, updates or voice.
    ctx.entry.icons.avatars.set(uid, null);
    ctx.logger.debug({ entryId: ctx.entry.id, clientId, uid, err: error }, "TeamSpeak client avatar unavailable");
  } finally {
    ctx.avatarRequests.delete(uid);
  }
}
