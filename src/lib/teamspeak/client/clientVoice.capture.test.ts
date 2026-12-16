import { describe, expect, it } from "vitest";
import { CAPTURE_FILES, hasCaptures, WITNESS_VOICE_FRAMES } from "../../../../test/support/tsCaptureFixtures.js";
import { replayServerPackets } from "../../../../test/support/tsCaptureReplay.js";
import { PacketType } from "../transport/packetTypes.js";
import { parseServerVoice, VoiceCodec } from "./clientVoice.js";

// The witness talks to the recorder in the default channel, see the activity script.
describe.skipIf(!hasCaptures)("voice as the servers forward it", () => {
  it.each(CAPTURE_FILES)("hands the frames on in order and ends with the empty one, %s", (file) => {
    const { voice } = replayServerPackets(file);

    const events = voice.map((packet) => parseServerVoice(packet)!);
    expect(events.map((event) => event.data)).toEqual(WITNESS_VOICE_FRAMES);
    expect(events.every((event) => event.codec === VoiceCodec.opusVoice && !event.whisper)).toBe(true);
    // One speaker, who is not the server itself.
    expect(new Set(events.map((event) => event.clientId)).size).toBe(1);
    expect(events[0].clientId).toBeGreaterThan(0);
  });

  it.each(CAPTURE_FILES)("numbers the packets without a gap, %s", (file) => {
    const { voice } = replayServerPackets(file);

    expect(voice.every((packet) => packet.type === PacketType.voice)).toBe(true);
    expect(voice.map((packet) => packet.index)).toEqual(voice.map((_, position) => voice[0].index + position));
  });
});
