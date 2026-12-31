import { handleRawScreenNotification, type ScreenShareHub } from "../../screenShare/index.js";
import type { SessionTeardownReason } from "../session/voiceSessionManager.js";
import type { VoiceConnection } from "../voiceTypes.js";
import { handleVoiceData } from "../audio/audioDownlink.js";
import { handleUplinkFrame } from "../audio/audioUplink.js";
import { registerVoiceDirectory, type VoiceDirectoryDeps } from "../directory/voiceDirectory.js";
import { registerMemberChanges } from "../directory/voiceMemberChanges.js";
import { addServerEvent } from "../directory/voiceServerEvents.js";
import { registerVoiceConnection, type VoiceConnectionDeps } from "../session/voiceConnection.js";
import { registerChatListeners } from "../../room/index.js";
import { registerServerChanges } from "../directory/voiceServerChanges.js";
import { sendProtocolError } from "../session/voiceFailures.js";
import { AUDIO_RATE_LIMIT_CLOSE_REASON, VoiceRateLimits } from "../session/voiceRateLimits.js";
import { routeTextFrame, type VoiceMessageRouterDeps } from "../messages/voiceMessageRouter.js";
import { GATEWAY_CLOSE } from "../../../protocol/index.js";

export interface ListenerDeps {
  screenHub: ScreenShareHub;
  directoryDeps: VoiceDirectoryDeps;
  hooks: VoiceConnectionDeps & VoiceMessageRouterDeps;
  teardown(entryId: string, reason: SessionTeardownReason): Promise<void>;
}

function registerSocket(ctx: VoiceConnection, deps: ListenerDeps): void {
  const entryId = ctx.entry.id;
  ctx.ws.on("pong", () => {
    ctx.entry.isAlive = true;
  });
  const limits = new VoiceRateLimits();
  ctx.ws.on("message", (data: Buffer | string, isBinary: boolean) => {
    if (isBinary) {
      const verdict = limits.audioFrame();
      if (verdict === "accept") handleUplinkFrame(ctx, data);
      else {
        ctx.entry.audio.ingressDroppedFrames++;
        if (verdict === "close") ctx.ws.close(GATEWAY_CLOSE.POLICY_VIOLATION, AUDIO_RATE_LIMIT_CLOSE_REASON);
      }
      return;
    }

    const text = limits.textFrame();
    if (!text.allowed) {
      if (text.reply) sendProtocolError(ctx.send, "FLOOD_PROTECTION", "Too many messages, slow down");
      return;
    }
    routeTextFrame(ctx, data, deps.hooks);
  });

  ctx.ws.on("close", () => {
    ctx.logger.info({ entryId }, "WebSocket closed");
    void deps.teardown(entryId, "websocket-close");
  });

  ctx.ws.on("error", (error) => {
    ctx.logger.error({ err: error, entryId }, "WebSocket error");
    void deps.teardown(entryId, "websocket-error");
  });
}

/**
 * Subscribes to TeamSpeak and the browser socket, call it before connect() because clients enter and leave during the
 * handshake. The TeamSpeak listeners go in this order: directory, screen share, voice data, chat, server changes, connection.
 */
export function registerListeners(ctx: VoiceConnection, deps: ListenerDeps): void {
  ctx.state.realtimeReady = true;
  registerVoiceDirectory(ctx, deps.directoryDeps);
  registerMemberChanges(ctx, deps.directoryDeps);
  ctx.tsClient.on("rawNotification", (notification) => {
    handleRawScreenNotification(deps.screenHub, ctx.entry, notification);
  });
  ctx.tsClient.on("voiceData", (data) => handleVoiceData(ctx, data));
  registerChatListeners({
    tsClient: ctx.tsClient,
    send: ctx.send,
    addServerEvent: (kind, message, params) => addServerEvent(ctx, kind, message, params),
  });
  registerServerChanges(ctx);
  registerVoiceConnection(ctx, deps.hooks);
  registerSocket(ctx, deps);
}
