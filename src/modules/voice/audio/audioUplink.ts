import { MAX_UPLINK_OPUS_BYTES, UPLINK_PCM_BYTES, UPLINK_TAG_OPUS_VOICE, UPLINK_TAG_PCM } from "../../../protocol/index.js";
import { VoiceCodec } from "../../teamspeak/index.js";
import type { VoiceConnection } from "../voiceTypes.js";
import { reportSelfActivity } from "../selfActivity.js";
import { whisperRecipients } from "../whisper.js";
import { sendProtocolError } from "../session/voiceFailures.js";

const INVALID_FRAME_WARN_INTERVAL_MS = 5_000;

/** Hot path: runs once per 20 ms browser frame per session. No allocation beyond what the encoder needs, no await. */
export function handleUplinkFrame(ctx: VoiceConnection, data: Buffer | string): void {
  const frame = typeof data === "string" ? Buffer.from(data) : data;
  if (!ctx.state.tsReady) {
    // The browser keeps sending during a reconnect, count instead of answering 50 times a second.
    ctx.entry.audio.ingressDroppedFrames++;
    return;
  }
  if (frame.length < 1) {
    reportInvalidFrame(ctx);
    return;
  }
  const tag = frame[0];
  const payload = frame.subarray(1);
  if (tag === UPLINK_TAG_PCM) {
    if (payload.length !== UPLINK_PCM_BYTES) {
      reportInvalidFrame(ctx);
      return;
    }
    markIngress(ctx);
    sendEncodedPcm(ctx, payload);
    return;
  }
  if (tag === UPLINK_TAG_OPUS_VOICE) {
    if (payload.length === 0 || payload.length > MAX_UPLINK_OPUS_BYTES) {
      reportInvalidFrame(ctx);
      return;
    }
    markIngress(ctx);
    forwardVoice(ctx, payload);
    return;
  }
  reportInvalidFrame(ctx);
}

function reportInvalidFrame(ctx: VoiceConnection): void {
  ctx.entry.audio.ingressDroppedFrames++;
  const now = Date.now();
  if (now - ctx.entry.uplink.invalidFrameWarnedAt > INVALID_FRAME_WARN_INTERVAL_MS) {
    ctx.entry.uplink.invalidFrameWarnedAt = now;
    sendProtocolError(ctx.send, "INVALID_AUDIO_FRAME", "Audio frame format is invalid");
  }
}

function markIngress(ctx: VoiceConnection): void {
  ctx.entry.audio.flows.ingress.touch(Date.now());
  ctx.entry.audio.ingressFrames++;
}

function sendEncodedPcm(ctx: VoiceConnection, pcm: Buffer): void {
  const encodeStartedAt = Date.now();
  try {
    if (ctx.entry.uplink.opusEncoder) {
      const encoded = ctx.entry.uplink.opusEncoder.encode(pcm);
      ctx.entry.audio.tsEncodeMaxMs = Math.max(ctx.entry.audio.tsEncodeMaxMs, Date.now() - encodeStartedAt);
      forwardVoice(ctx, encoded);
    } else {
      // Encoder unavailable (init failed or torn down mid-flight), say so instead of dropping silently.
      if (Date.now() - ctx.entry.uplink.opusEncoderWarnedAt > 5_000) {
        ctx.entry.uplink.opusEncoderWarnedAt = Date.now();
        ctx.send({ type: "audioError", code: "AUDIO_ENCODER_UNAVAILABLE", detail: "Opus encoder unavailable" });
      }
    }
  } catch {
    // A frame arriving during shutdown is safe to discard.
    ctx.entry.audio.tsSendErrors++;
  }
}

function forwardVoice(ctx: VoiceConnection, encoded: Buffer): void {
  try {
    const recipients = whisperRecipients(ctx.entry.whisper);
    if (recipients) ctx.tsClient.sendWhisper(encoded, recipients, VoiceCodec.opusVoice);
    else ctx.tsClient.sendVoice(encoded, VoiceCodec.opusVoice);
    ctx.entry.audio.flows.tsSend.touch(Date.now());
    ctx.entry.audio.tsSendFrames++;
    reportSelfActivity(ctx);
  } catch {
    // A frame arriving during shutdown is safe to discard.
    ctx.entry.audio.tsSendErrors++;
  }
}
