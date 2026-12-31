import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { UPLINK_TAG_OPUS_VOICE } from "../../../protocol/index.js";
import { VoiceCodec } from "../../teamspeak/index.js";
import type { VoiceConnection, WebClientEntry } from "../voiceTypes.js";
import { handleVoiceData } from "./audioDownlink.js";
import { createAudioFlowStats, snapshotAudioStats } from "./audioStats.js";
import { handleUplinkFrame } from "./audioUplink.js";

const connection = () => {
  const entry = {
    audio: createAudioFlowStats(),
    webrtc: null,
    whisper: { targetIds: new Set<number>(), active: false },
    selfActivityAt: 0,
  };
  const ctx = {
    entry,
    ws: { readyState: WebSocket.OPEN, bufferedAmount: 0, send: vi.fn() },
    state: { tsReady: true },
    tsClient: { sendVoice: vi.fn(), getClientId: vi.fn(() => 0) },
  } as unknown as VoiceConnection;
  return { ctx, stats: () => snapshotAudioStats(entry as unknown as WebClientEntry) };
};

describe("audio flow timing", () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000 }));
  afterEach(() => vi.useRealTimers());

  it("keeps the first and last time and the longest gap of the uplink", () => {
    const { ctx, stats } = connection();
    const frame = Buffer.from([UPLINK_TAG_OPUS_VOICE, 1]);
    for (const at of [1_000, 1_020, 1_110, 1_130]) {
      vi.setSystemTime(at);
      handleUplinkFrame(ctx, frame);
    }
    expect(stats()).toMatchObject({
      ingressFrames: 4,
      ingressFirstAt: 1_000,
      ingressLastAt: 1_130,
      ingressMaxGapMs: 90,
      tsSendFrames: 4,
      tsSendFirstAt: 1_000,
      tsSendLastAt: 1_130,
      tsSendMaxGapMs: 90,
    });
  });

  it("keeps the same for the downlink", () => {
    const { ctx, stats } = connection();
    for (const at of [1_000, 1_070, 1_090]) {
      vi.setSystemTime(at);
      handleVoiceData(ctx, { clientId: 2, codec: VoiceCodec.opusVoice, data: Buffer.from([1]) });
    }
    const expected = { FirstAt: 1_000, LastAt: 1_090, MaxGapMs: 70 };
    for (const flow of ["tsReceive", "egress", "egressSent"])
      for (const [field, value] of Object.entries(expected)) expect(stats()).toHaveProperty(`${flow}${field}`, value);
  });
});
