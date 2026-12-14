import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeOpus, sineFrames } from "../../../../test/support/audio.js";
import { createOpusCodec } from "../voiceOpus.js";
import { AUDIO_CHANNELS, WebRtcMixer } from "./webrtcMixer.js";

vi.mock("../voiceOpus.js", { spy: true });

const logger = { warn: () => undefined } as never;
const newMixer = () =>
  new WebRtcMixer(
    createOpusCodec(48_000, AUDIO_CHANNELS),
    {
      webrtcQueuePeakFrames: 0,
      webrtcQueueDroppedFrames: 0,
      webrtcQueueUnderrunTicks: 0,
      webrtcDownlinkDecodedFrames: 0,
      webrtcDownlinkDecodeErrors: 0,
      webrtcDownlinkShortFrames: 0,
    },
    logger,
  );

let frame: Buffer;
const voice = (clientId: number) => ({ clientId, data: frame, codec: 4 as const });

/** Watches dispose on the decoder the mixer creates while `speak` runs. */
const decoderOf = (speak: () => void) => {
  const before = vi.mocked(createOpusCodec).mock.results.length;
  speak();
  return vi.spyOn(vi.mocked(createOpusCodec).mock.results[before]!.value, "dispose");
};

const rms = (packet: Buffer) => {
  const samples = decodeOpus([packet]);
  return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
};

beforeEach(() => {
  const encoder = createOpusCodec(48_000, 1);
  frame = encoder.encode(sineFrames(440, 1)[0]!);
  encoder.dispose();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("WebRtcMixer speakers", () => {
  it("frees the decoder and queued audio of each speaker who leaves", () => {
    const mixer = newMixer();
    const [first, second, staying] = [1, 2, 3].map((id) => decoderOf(() => mixer.pushTeamSpeakVoice(voice(id))));

    mixer.removeSpeaker(1);
    mixer.removeSpeaker(2);

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(staying).not.toHaveBeenCalled();
    expect(mixer.getQueueFrameCount()).toBe(1);
    expect(mixer.takeActiveSpeakers()).toEqual([3]);
    mixer.close();
  });

  it("starts over at unit volume when a later client gets the same id", () => {
    const mixer = newMixer();
    mixer.setMemberVolume(7, 0);
    mixer.pushTeamSpeakVoice(voice(7));

    mixer.removeSpeaker(7);
    mixer.pushTeamSpeakVoice(voice(7));

    expect(rms(mixer.mixNextFrame()!)).toBeGreaterThan(1000);
    mixer.close();
  });

  it("frees decoders that were quiet for a minute once a new speaker starts", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    const mixer = newMixer();
    const quiet = decoderOf(() => mixer.pushTeamSpeakVoice(voice(1)));
    const talking = decoderOf(() => mixer.pushTeamSpeakVoice(voice(2)));
    clock.mockReturnValue(30_000);
    mixer.pushTeamSpeakVoice(voice(2));

    clock.mockReturnValue(60_001);
    mixer.pushTeamSpeakVoice(voice(3));

    expect(quiet).toHaveBeenCalledOnce();
    expect(talking).not.toHaveBeenCalled();
    mixer.close();
  });
});
