import { describe, expect, it } from "vitest";
import { requestStereoOpus } from "@/features/voice/engine/opusSdp";

const sdp = (...lines: string[]) => ["v=0", "m=audio 9 UDP/TLS/RTP/SAVPF 111 0", ...lines, ""].join("\r\n");

describe("requestStereoOpus", () => {
  it("adds stereo=1 to the Opus fmtp line and keeps its other parameters", () => {
    expect(requestStereoOpus(sdp("a=rtpmap:111 opus/48000/2", "a=fmtp:111 minptime=10;useinbandfec=1"))).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;stereo=1\r\n",
    );
  });

  it("replaces an explicit stereo=0 instead of adding a second value", () => {
    expect(requestStereoOpus(sdp("a=rtpmap:111 opus/48000/2", "a=fmtp:111 stereo=0;useinbandfec=1"))).toContain(
      "a=fmtp:111 useinbandfec=1;stereo=1\r\n",
    );
  });

  it("adds an fmtp line after the Opus rtpmap when the offer has none", () => {
    expect(requestStereoOpus(sdp("a=rtpmap:111 opus/48000/2", "a=rtpmap:0 PCMU/8000")).split("\r\n")).toEqual([
      "v=0",
      "m=audio 9 UDP/TLS/RTP/SAVPF 111 0",
      "a=rtpmap:111 opus/48000/2",
      "a=fmtp:111 stereo=1",
      "a=rtpmap:0 PCMU/8000",
      "",
    ]);
  });

  it("returns an offer that already asks for stereo unchanged", () => {
    const firefox = ["v=0", "a=rtpmap:109 opus/48000/2", "a=fmtp:109 maxplaybackrate=48000;stereo=1;useinbandfec=1", ""].join("\r\n");
    expect(requestStereoOpus(firefox)).toBe(firefox);
  });

  it("leaves other codecs alone", () => {
    const input = sdp("a=rtpmap:111 opus/48000/2", "a=fmtp:111 stereo=1", "a=rtpmap:101 telephone-event/8000", "a=fmtp:101 0-15");
    expect(requestStereoOpus(input)).toBe(input);
  });
});
