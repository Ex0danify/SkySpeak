import { describe, expect, it } from "vitest";
import { clearWhisper, createWhisperState, pruneWhisperTargets, whisperRecipients } from "./whisper.js";

const whisperingTo = (targetIds: number[], active = true) => ({ targetIds: new Set(targetIds), active });

describe("whisper state", () => {
  it("is cleared to no targets and switched off", () => {
    const whisper = whisperingTo([1, 2]);
    clearWhisper(whisper);
    expect(whisper).toEqual(createWhisperState());
  });

  it("names recipients only while active with targets", () => {
    expect(whisperRecipients(whisperingTo([2, 1]))).toEqual([2, 1]);
    expect(whisperRecipients(whisperingTo([1], false))).toBeNull();
    expect(whisperRecipients(whisperingTo([]))).toBeNull();
  });

  it("forgets unreachable targets and switches off with the last one", () => {
    const whisper = whisperingTo([1, 2]);
    expect(pruneWhisperTargets(whisper, () => true)).toBe(false);
    expect(pruneWhisperTargets(whisper, (id) => id !== 1)).toBe(true);
    expect(whisper).toEqual(whisperingTo([2]));
    expect(pruneWhisperTargets(whisper, () => false)).toBe(true);
    expect(whisper).toEqual(whisperingTo([], false));
  });
});
