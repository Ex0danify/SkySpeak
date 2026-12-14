import { describe, expect, it, vi } from "vitest";
import { createOpusCodec } from "./opusCodec.js";
import { opusModule } from "./opusModule.js";

const RATE = 48000;
const FRAME = 960;

function tone(): Buffer {
  const pcm = Buffer.allocUnsafe(FRAME * 2);
  for (let i = 0; i < FRAME; i++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / RATE) * 0.3 * 32767), i * 2);
  return pcm;
}

describe("opusCodec resilience", () => {
  it("returns no audio for empty or garbage input without throwing", () => {
    const codec = createOpusCodec(RATE, 1);
    try {
      expect(codec.decode(Buffer.alloc(0)).length).toBe(0);
      expect(() => codec.decode(Buffer.from([0xff, 0x13, 0x37, 0x00, 0x42]))).not.toThrow();
      expect(codec.decode(Buffer.alloc(5000, 0xaa)).length).toBe(0); // oversized
    } finally {
      codec.dispose();
    }
  });

  it("keeps encoding after reset", () => {
    const codec = createOpusCodec(RATE, 1);
    try {
      expect(codec.encode(tone()).length).toBeGreaterThan(0);
      codec.reset();
      expect(codec.encode(tone()).length).toBeGreaterThan(0);
    } finally {
      codec.dispose();
    }
  });

  it.each([
    ["empty", 1, 0],
    ["an odd length", 1, FRAME * 2 + 1],
    ["half a stereo sample", 2, FRAME * 4 + 2],
    ["more than the largest frame", 1, 5760 * 2 + 2],
  ])("rejects PCM of %s before writing it", (_case, channels, bytes) => {
    const codec = createOpusCodec(RATE, channels);
    try {
      expect(() => codec.encode(Buffer.alloc(bytes))).toThrow(RangeError);
    } finally {
      codec.dispose();
    }
  });

  it.each([
    ["first", 0],
    ["second", 1],
  ])("frees what it allocated when the %s scratch buffer cannot be allocated", (_case, failing) => {
    const m = opusModule();
    const malloc = m._malloc.bind(m);
    const allocated: number[] = [];
    let calls = 0;
    const mallocSpy = vi.spyOn(m, "_malloc").mockImplementation((size) => {
      if (calls++ === failing) return 0;
      const ptr = malloc(size);
      allocated.push(ptr);
      return ptr;
    });
    const freeSpy = vi.spyOn(m, "_free");
    const ccallSpy = vi.spyOn(m, "ccall");
    try {
      expect(() => createOpusCodec(RATE, 1)).toThrow("Opus codec could not be created");
      expect(freeSpy.mock.calls.map(([ptr]) => ptr)).toEqual(allocated);
      expect(ccallSpy.mock.calls.map(([name]) => name)).toEqual(["enc_create", "dec_create", "enc_destroy", "dec_destroy"]);
    } finally {
      mallocSpy.mockRestore();
      freeSpy.mockRestore();
      ccallSpy.mockRestore();
    }
  });

  it("is idempotent on dispose", () => {
    const codec = createOpusCodec(RATE, 1);
    codec.dispose();
    expect(() => codec.dispose()).not.toThrow();
  });

  it("writes nothing into the freed buffers when used after dispose", () => {
    const codec = createOpusCodec(RATE, 1);
    const packet = codec.encode(tone());
    codec.dispose();
    const setSpy = vi.spyOn(opusModule().HEAPU8, "set");
    try {
      expect(() => codec.encode(tone())).toThrow("Opus codec is disposed");
      expect(codec.decode(packet).length).toBe(0);
      expect(() => codec.reset()).not.toThrow();
      expect(setSpy).not.toHaveBeenCalled();
    } finally {
      setSpy.mockRestore();
    }
  });

  it("does not leak heap across many create/dispose cycles", () => {
    const pcm = tone();
    // Warm up so one-time allocations settle before the baseline.
    for (let i = 0; i < 50; i++) {
      const c = createOpusCodec(RATE, 1);
      c.decode(c.encode(pcm));
      c.dispose();
    }
    const before = opusModule().HEAPU8.length;
    for (let i = 0; i < 2000; i++) {
      const c = createOpusCodec(RATE, 1);
      c.decode(c.encode(pcm));
      c.dispose();
    }
    expect(opusModule().HEAPU8.length).toBe(before);
  });

  it("supports a stereo (music) codec", () => {
    const codec = createOpusCodec(RATE, 2);
    try {
      const pcm = Buffer.alloc(FRAME * 2 * 2); // 960 stereo frames, interleaved int16
      for (let i = 0; i < FRAME * 2; i++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / RATE) * 0.3 * 32767), i * 2);
      const out = codec.decode(codec.encode(pcm));
      expect(out.length).toBe(FRAME * 2 * 2);
    } finally {
      codec.dispose();
    }
  });
});
