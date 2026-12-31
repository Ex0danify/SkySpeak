import type { VoiceConnection } from "./voiceTypes.js";

const SELF_ACTIVITY_INTERVAL_MS = 100;

/**
 * Called for every frame sent to TeamSpeak. The browser only shows us speaking while the gateway really
 * forwards our voice and the channel lets it through, a moderated channel drops it without telling us.
 */
export function reportSelfActivity(ctx: VoiceConnection): void {
  const { entry } = ctx;
  const selfId = ctx.tsClient.getClientId();
  if (!selfId || !ctx.tsClient.isConnected() || !ctx.tsClient.canSpeak()) return;
  const now = Date.now();
  if (now - entry.selfActivityAt < SELF_ACTIVITY_INTERVAL_MS) return;
  entry.selfActivityAt = now;
  ctx.send({ type: "voiceActivity", clientIds: [selfId] });
}

/** Tells the browser when the server starts or stops letting us write to the channel or the server. */
export function syncChatState(ctx: VoiceConnection): void {
  const canWriteChannel = ctx.tsClient.canSendText("channel");
  const canWriteServer = ctx.tsClient.canSendText("server");
  if (canWriteChannel === ctx.entry.permissions.canWriteChannel && canWriteServer === ctx.entry.permissions.canWriteServer) return;
  ctx.entry.permissions.canWriteChannel = canWriteChannel;
  ctx.entry.permissions.canWriteServer = canWriteServer;
  if (ctx.state.initialStateSent) ctx.send({ type: "chatState", canWriteChannel, canWriteServer });
}

/** Sends the browser our permissions when they differ from what it was told last. */
export function syncPermissions(ctx: VoiceConnection): void {
  if (!ctx.state.initialStateSent) return;
  const entries = ctx.tsClient.permissions();
  const signature = JSON.stringify(entries);
  if (signature === ctx.entry.permissions.sent) return;
  ctx.entry.permissions.sent = signature;
  ctx.send({ type: "permissions", entries });
}

/** Tells the browser when our talk right in the current channel changes. Call it after the directory moved. */
export function syncTalkState(ctx: VoiceConnection): void {
  const canSpeak = ctx.tsClient.canSpeak();
  if (canSpeak === ctx.entry.permissions.canSpeak) return;
  ctx.entry.permissions.canSpeak = canSpeak;
  if (ctx.state.initialStateSent) ctx.send({ type: "talkState", canSpeak });
}
