import { describe, expect, it } from "vitest";
import { setOpusFmtpParameters } from "./opusFmtp.js";

const sdp = (...lines: string[]) => ["v=0", "m=audio 9 UDP/TLS/RTP/SAVPF 111 0", ...lines, ""].join("\r\n");

describe("setOpusFmtpParameters", () => {
  it("overrides existing values and keeps the other parameters of the Opus fmtp line", () => {
    const result = setOpusFmtpParameters(sdp("a=rtpmap:111 opus/48000/2", "a=fmtp:111 minptime=10;stereo=1;useinbandfec=1"), {
      stereo: "0",
      "sprop-stereo": "1",
    });
    expect(result).toContain("a=fmtp:111 minptime=10;stereo=0;useinbandfec=1;sprop-stereo=1\r\n");
  });

  it("adds an fmtp line right after the Opus rtpmap when there is none", () => {
    const result = setOpusFmtpParameters(sdp("a=rtpmap:111 OPUS/48000/2", "a=rtpmap:0 PCMU/8000"), { "sprop-stereo": "1" });
    expect(result.split("\r\n")).toEqual([
      "v=0",
      "m=audio 9 UDP/TLS/RTP/SAVPF 111 0",
      "a=rtpmap:111 OPUS/48000/2",
      "a=fmtp:111 sprop-stereo=1",
      "a=rtpmap:0 PCMU/8000",
      "",
    ]);
  });

  it("leaves fmtp lines of other codecs alone", () => {
    const input = sdp("a=rtpmap:111 opus/48000/2", "a=fmtp:111 stereo=1", "a=rtpmap:101 telephone-event/8000", "a=fmtp:101 0-15");
    expect(setOpusFmtpParameters(input, { stereo: "0" })).toContain("a=fmtp:101 0-15\r\n");
  });
});
