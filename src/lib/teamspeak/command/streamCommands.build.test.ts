import { describe, expect, it } from "vitest";
import { buildCommand } from "../wire/commandText.js";
import type { CommandRequest } from "./commandTracker.js";
import {
  joinStreamRequest,
  removeClientFromStream,
  requestStreamInfo,
  respondJoinStreamRequest,
  setupStream,
  stopStream,
  streamSignaling,
} from "./streamCommands.js";

const text = (request: CommandRequest) => buildCommand(request.name, request.params, request);

describe("stream command builders", () => {
  it("builds the commands of a stream's owner", () => {
    const setup = { name: "my screen", type: 3, bitrate: 4608, accessibility: 1, mode: 1, viewerLimit: 0, audio: true };
    expect(text(setupStream(setup))).toBe("setupstream name=my\\sscreen type=3 bitrate=4608 accessibility=1 mode=1 viewer_limit=0 audio=1");
    expect(text(respondJoinStreamRequest({ streamId: "s1", clientId: 7, accept: true, offer: "v=0\r\n" }))).toBe(
      "respondjoinstreamrequest id=s1 clid=7 msg= offer=v=0\\r\\n decision=1",
    );
    expect(text(removeClientFromStream("s1", 7))).toBe("removeclientfromstream id=s1 clid=7 reason=1");
    expect(text(stopStream("s1"))).toBe("stopstream id=s1 reason=1");
  });

  it("builds the commands of a viewer", () => {
    expect(text(requestStreamInfo(3))).toBe("requeststreaminfo clid=3");
    expect(text(joinStreamRequest("s1", 3))).toBe("joinstreamrequest id=s1 clid=3 msg= is_remove=0 muted=0 volume=0 hidden=0");
    expect(text(streamSignaling("s1", 3, '{"cmd":"answer"}'))).toBe('streamsignaling id=s1 clid=3 json={"cmd":"answer"}');
  });

  it("refuses a client id the server cannot have", () => {
    expect(() => requestStreamInfo(0)).toThrow(TypeError);
    expect(() => removeClientFromStream("s1", 0x10000)).toThrow(TypeError);
  });
});
