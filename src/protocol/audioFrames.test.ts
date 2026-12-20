import { describe, expect, it } from "vitest";
import {
  AUDIO_FRAME_SAMPLES,
  AUDIO_SAMPLE_RATE,
  DOWNLINK_HEADER_BYTES,
  MAX_UPLINK_OPUS_BYTES,
  opusChannelsForCodec,
  parseDownlinkFrame,
  UPLINK_PCM_BYTES,
  UPLINK_TAG_OPUS_VOICE,
  UPLINK_TAG_PCM,
  writeDownlinkHeader,
} from "./audioFrames.js";

describe("the audio frame format", () => {
  it("keeps the numbers both sides were built with", () => {
    expect([AUDIO_SAMPLE_RATE, AUDIO_FRAME_SAMPLES, UPLINK_PCM_BYTES, MAX_UPLINK_OPUS_BYTES]).toEqual([48_000, 960, 1_920, 1_024]);
    expect([UPLINK_TAG_PCM, UPLINK_TAG_OPUS_VOICE, DOWNLINK_HEADER_BYTES]).toEqual([0, 4, 3]);
  });

  it("decodes Opus Music as stereo and everything else as mono", () => {
    expect([4, 5, 0, 2].map(opusChannelsForCodec)).toEqual([1, 2, 1, 1]);
  });
});

describe("the downlink frame", () => {
  it("is written as the codec, the client id in big endian and then the payload", () => {
    const frame = new Uint8Array([0, 0, 0, 7, 8]);
    writeDownlinkHeader(frame, 5, 0x1234);
    expect([...frame]).toEqual([5, 0x12, 0x34, 7, 8]);
  });

  it("is read back with the payload as a view", () => {
    const frame = new Uint8Array([5, 0xff, 0xfe, 7, 8]);
    const parsed = parseDownlinkFrame(frame)!;
    expect(parsed).toMatchObject({ codec: 5, clientId: 0xfffe });
    expect([...parsed.payload]).toEqual([7, 8]);
    expect(parsed.payload.buffer).toBe(frame.buffer);
  });

  it("is nothing without a payload", () => {
    expect(parseDownlinkFrame(new Uint8Array([4, 0, 9]))).toBeUndefined();
    expect(parseDownlinkFrame(new Uint8Array())).toBeUndefined();
  });
});
