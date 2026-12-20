import { describe, expect, it } from "vitest";
import { sniffRaster, toDataUri } from "./rasterImage.js";

const bytes = (...values: number[]) => Uint8Array.from(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("sniffRaster", () => {
  it.each([
    ["png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), "image/png"],
    ["jpeg", bytes(0xff, 0xd8, 0xff, 0xe0), "image/jpeg"],
    ["gif87a", text("GIF87a.."), "image/gif"],
    ["gif89a", text("GIF89a.."), "image/gif"],
    ["webp", text("RIFF\0\0\0\0WEBPVP8 "), "image/webp"],
  ])("recognizes %s by its first bytes", (_name, data, mime) => {
    expect(sniffRaster(data)).toBe(mime);
  });

  it.each([
    ["html", text("<!doctype html><html></html>")],
    ["a wave file", text("RIFF\0\0\0\0WAVEfmt ")],
    ["a cut off png signature", bytes(0x89, 0x50, 0x4e, 0x47)],
    ["empty", new Uint8Array()],
  ])("rejects %s", (_name, data) => {
    expect(sniffRaster(data)).toBeNull();
  });
});

describe("toDataUri", () => {
  it("writes the bytes as base64 under the given type", () => {
    expect(toDataUri("image/png", bytes(1, 2, 3))).toBe("data:image/png;base64,AQID");
  });
});
