// The module-level shared ICE config. The normalizer itself is tested in the protocol.
import { afterEach, describe, expect, it } from "vitest";
import { getScreenShareIceServers, setScreenShareIceServers } from "@/features/session/iceServers";

const DEFAULTS = [{ urls: "stun:turn.teamspeak.com:3478" }, { urls: "stun:turn2.teamspeak.com:3478" }];

afterEach(() => setScreenShareIceServers(undefined));

describe("shared screen-share ICE config", () => {
  it("starts on the defaults, is replaced by set, and is module-level", () => {
    expect(getScreenShareIceServers()).toEqual(DEFAULTS);
    setScreenShareIceServers([{ urls: "turn:mine" }]);
    expect(getScreenShareIceServers()).toEqual([{ urls: "turn:mine" }]);
  });

  it.each([undefined, null, "stun:x", {}, [], [{ urls: "http://nope" }]])("falls back to the defaults for %j", (raw) => {
    setScreenShareIceServers([{ urls: "turn:mine" }]);
    setScreenShareIceServers(raw);
    expect(getScreenShareIceServers()).toEqual(DEFAULTS);
  });

  it("applies the gateway's limits to what it was sent", () => {
    setScreenShareIceServers([{ urls: ["turn:a", `turn:${"x".repeat(600)}`], username: "u".repeat(600), credential: "c" }]);
    expect(getScreenShareIceServers()).toEqual([{ urls: "turn:a", credential: "c" }]);
    setScreenShareIceServers(Array.from({ length: 12 }, (_, i) => ({ urls: `stun:h${i}` })));
    expect(getScreenShareIceServers()).toHaveLength(8);
  });
});
