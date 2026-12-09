import { describe, expect, it } from "vitest";
import { decodeOpus, powerAt, sineFrames } from "../../../../test/support/audio.js";
import { AUDIO_CHANNELS, WebRtcMixer, type WebRtcMixerStats } from "./webrtcMixer.js";
import { createOpusCodec } from "../voiceOpus.js";

const logger = { warn: () => undefined } as never;
const newStats = (): WebRtcMixerStats => ({
  webrtcQueuePeakFrames: 0,
  webrtcQueueDroppedFrames: 0,
  webrtcQueueUnderrunTicks: 0,
  webrtcDownlinkDecodedFrames: 0,
  webrtcDownlinkDecodeErrors: 0,
  webrtcDownlinkShortFrames: 0,
});
const newMixer = (stats = newStats()) => ({ stats, mixer: new WebRtcMixer(createOpusCodec(48_000, AUDIO_CHANNELS), stats, logger) });
const opusFrames = (hz: number, count: number): Buffer[] => {
  const encoder = createOpusCodec(48_000, 1);
  try {
    return sineFrames(hz, count).map((pcm) => encoder.encode(pcm));
  } finally {
    encoder.dispose();
  }
};
const voice = (clientId: number, data: Buffer) => ({ clientId, data, codec: 4 as const });
const music = (clientId: number, data: Buffer) => ({ clientId, data, codec: 5 as const });

/** Opus Music frames with a different tone on each channel. */
const stereoOpusFrames = (leftHz: number, rightHz: number, count: number): Buffer[] => {
  const encoder = createOpusCodec(48_000, 2);
  const right = sineFrames(rightHz, count);
  try {
    return sineFrames(leftHz, count).map((left, frame) => encoder.encode(interleave(left, right[frame]!)));
  } finally {
    encoder.dispose();
  }
};
const interleave = (left: Buffer, right: Buffer): Buffer => {
  const stereo = Buffer.alloc(left.length * 2);
  for (let sample = 0; sample < left.length / 2; sample++) {
    stereo.writeInt16LE(left.readInt16LE(sample * 2), sample * 4);
    stereo.writeInt16LE(right.readInt16LE(sample * 2), sample * 4 + 2);
  }
  return stereo;
};
/** Decodes like a stereo browser and splits the result into its channels. */
const decodeStereo = (packets: Buffer[]): { left: Int16Array; right: Int16Array } => {
  const decoder = createOpusCodec(48_000, 2);
  try {
    const pcm = Buffer.concat(packets.map((packet) => decoder.decode(packet)));
    const frames = pcm.length / 4;
    const left = new Int16Array(frames);
    const right = new Int16Array(frames);
    for (let frame = 0; frame < frames; frame++) {
      left[frame] = pcm.readInt16LE(frame * 4);
      right[frame] = pcm.readInt16LE(frame * 4 + 2);
    }
    return { left, right };
  } finally {
    decoder.dispose();
  }
};
const rms = (samples: Int16Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

describe("WebRtcMixer", () => {
  it("keeps the RTP timeline running with a silent packet when no speaker has queued audio", () => {
    const packet = newMixer().mixer.mixNextFrame();
    expect(packet).not.toBeNull();
    expect(rms(decodeOpus([packet!]))).toBeLessThan(5);
  });

  it("encodes a lone 20 ms Opus frame at unit volume instead of forwarding the speaker's packet", () => {
    const { mixer } = newMixer();
    const [frame] = opusFrames(440, 1);
    mixer.pushTeamSpeakVoice(voice(7, frame!));
    const packet = mixer.mixNextFrame();
    expect(packet?.equals(frame!)).toBe(false);
    expect(rms(decodeOpus([packet!]))).toBeGreaterThan(1000);
    expect(mixer.getQueueFrameCount()).toBe(0);
  });

  // Upstream 7baeff0. Packets from the speaker and from the gateway's own encoder, interleaved on one RTP stream, left the
  // listener's decoder with the wrong history and it suppressed speech without any packet being lost.
  for (const scenario of ["silence gaps", "alternating speakers"] as const) {
    it(`keeps every tick audible for a listener decoding one continuous stream: ${scenario}`, () => {
      const { mixer } = newMixer();
      const sources = [createOpusCodec(48_000, 1), createOpusCodec(48_000, 1)];
      const listener = createOpusCodec(48_000, 1);
      const heard = () => {
        const pcm = listener.decode(mixer.mixNextFrame()!);
        return rms(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2));
      };
      for (let tick = 0; tick < 50; tick++) heard();
      const quiet: number[] = [];
      sineFrames(440, 50).forEach((pcm, frame) => {
        const speaker = scenario === "alternating speakers" ? frame % 2 : 0;
        mixer.pushTeamSpeakVoice(voice(speaker + 2, sources[speaker]!.encode(pcm)));
        if (heard() <= 500) quiet.push(frame);
        if (scenario === "silence gaps") heard();
      });
      sources.forEach((source) => source.dispose());
      listener.dispose();
      expect(quiet, `quiet ticks at frames ${quiet.join(",")}`).toEqual([]);
    });
  }

  it("re-encodes when the speaker volume is not 1, and silences at 0", () => {
    const { mixer } = newMixer();
    const [frame] = opusFrames(440, 3);
    mixer.setMemberVolume(7, 0);
    mixer.pushTeamSpeakVoice(voice(7, frame!));
    const packet = mixer.mixNextFrame();
    expect(packet).not.toBeNull();
    expect(packet!.equals(frame!)).toBe(false);
    expect(rms(decodeOpus([packet!]))).toBeLessThan(5);
  });

  it("mixes two speakers into one packet", () => {
    const { mixer } = newMixer();
    mixer.pushTeamSpeakVoice(voice(1, opusFrames(440, 1)[0]!));
    mixer.pushTeamSpeakVoice(voice(2, opusFrames(880, 1)[0]!));
    const packet = mixer.mixNextFrame();
    expect(packet).not.toBeNull();
    expect(rms(decodeOpus([packet!]))).toBeGreaterThan(1000);
    expect(mixer.getQueueFrameCount()).toBe(0);
  });

  it("caps each speaker queue at 4 frames and counts the drops", () => {
    const { mixer, stats } = newMixer();
    for (const frame of opusFrames(440, 6)) mixer.pushTeamSpeakVoice(voice(1, frame));
    expect(mixer.getQueueFrameCount()).toBe(4);
    expect(stats.webrtcQueueDroppedFrames).toBe(2);
    expect(stats.webrtcQueuePeakFrames).toBe(4);
  });

  it("keeps one frame per speaker after a late tick", () => {
    const { mixer, stats } = newMixer();
    for (const frame of opusFrames(440, 3)) mixer.pushTeamSpeakVoice(voice(1, frame));
    mixer.trimQueuesAfterLateTick();
    expect(mixer.getQueueFrameCount()).toBe(1);
    expect(stats.webrtcQueueDroppedFrames).toBe(2);
  });

  it("reports loud speakers once", () => {
    const { mixer } = newMixer();
    mixer.pushTeamSpeakVoice(voice(3, opusFrames(440, 1)[0]!));
    expect(mixer.takeActiveSpeakers()).toEqual([3]);
    expect(mixer.takeActiveSpeakers()).toEqual([]);
  });

  it("keeps both channels of Opus Music apart", () => {
    const { mixer } = newMixer();
    const packets = stereoOpusFrames(440, 880, 10).map((frame) => {
      mixer.pushTeamSpeakVoice(music(4, frame));
      return mixer.mixNextFrame()!;
    });
    const { left, right } = decodeStereo(packets);
    expect(powerAt(left, 440)).toBeGreaterThan(powerAt(left, 880) * 20);
    expect(powerAt(right, 880)).toBeGreaterThan(powerAt(right, 440) * 20);
  });

  it("plays Opus Voice on both channels", () => {
    const { mixer } = newMixer();
    const packets = opusFrames(440, 10).map((frame) => {
      mixer.pushTeamSpeakVoice(voice(4, frame));
      return mixer.mixNextFrame()!;
    });
    const { left, right } = decodeStereo(packets);
    expect(rms(left)).toBeGreaterThan(1000);
    expect(rms(right)).toBeCloseTo(rms(left), -1);
  });

  it("drops queued voice and decodes stereo when a speaker switches to music", () => {
    const { mixer } = newMixer();
    for (const frame of opusFrames(440, 3)) mixer.pushTeamSpeakVoice(voice(4, frame));
    const packets = stereoOpusFrames(440, 880, 10).map((frame, index) => {
      mixer.pushTeamSpeakVoice(music(4, frame));
      if (index === 0) expect(mixer.getQueueFrameCount()).toBe(1);
      return mixer.mixNextFrame()!;
    });
    const { left, right } = decodeStereo(packets);
    expect(powerAt(left, 440)).toBeGreaterThan(powerAt(left, 880) * 20);
    expect(powerAt(right, 880)).toBeGreaterThan(powerAt(right, 440) * 20);
  });

  it("produces nothing after close", () => {
    const { mixer } = newMixer();
    mixer.pushTeamSpeakVoice(voice(1, opusFrames(440, 1)[0]!));
    mixer.close();
    expect(mixer.mixNextFrame()).toBeNull();
    expect(mixer.getQueueFrameCount()).toBe(0);
  });
});
