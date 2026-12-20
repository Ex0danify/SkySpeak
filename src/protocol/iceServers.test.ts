import { describe, expect, it } from "vitest";
import { DEFAULT_SCREEN_SHARE_ICE_SERVERS, normalizeScreenShareIceServers } from "./iceServers.js";

describe("normalizeScreenShareIceServers", () => {
  it("falls back to TeamSpeak's public STUN servers when nothing usable is configured", () => {
    for (const configured of [
      undefined,
      null,
      "stun:a",
      {},
      [],
      [null, 5, "stun:a", ["stun:a"]],
      [{}, { urls: [] }, { urls: 7 }, { urls: "http://evil.test" }],
    ]) {
      expect(normalizeScreenShareIceServers(configured)).toEqual([...DEFAULT_SCREEN_SHARE_ICE_SERVERS]);
    }
  });

  it("returns copies of the defaults, so a caller cannot change them for the next session", () => {
    const first = normalizeScreenShareIceServers();
    (first[0] as { urls: string }).urls = "stun:changed.test";
    first.pop();
    expect(normalizeScreenShareIceServers()).toEqual([...DEFAULT_SCREEN_SHARE_ICE_SERVERS]);
    expect(DEFAULT_SCREEN_SHARE_ICE_SERVERS).toHaveLength(2);
  });

  it("keeps stun, stuns, turn and turns URLs (any case, trimmed) and drops every other scheme", () => {
    const result = normalizeScreenShareIceServers([
      {
        urls: ["  stun:a.test:3478 ", "STUNS:b.test", "turn:c.test", "Turns:d.test", "http://e.test", "javascript:alert(1)", "", "   ", 5],
      },
    ]);
    expect(result).toEqual([{ urls: ["stun:a.test:3478", "STUNS:b.test", "turn:c.test", "Turns:d.test"] }]);
  });

  it("writes a single URL as a string and removes duplicate URLs", () => {
    expect(normalizeScreenShareIceServers([{ urls: "stun:a.test" }, { urls: ["stun:b.test", "stun:b.test"] }])).toEqual([
      { urls: "stun:a.test" },
      { urls: "stun:b.test" },
    ]);
  });

  it("drops a URL longer than 512 characters and keeps one of exactly 512", () => {
    const exact = `stun:${"a".repeat(507)}`;
    expect(exact).toHaveLength(512);
    expect(normalizeScreenShareIceServers([{ urls: [exact, `${exact}a`] }])).toEqual([{ urls: exact }]);
  });

  it("passes a TURN username and credential through, and drops one that is too long or not a string", () => {
    expect(normalizeScreenShareIceServers([{ urls: "turn:t.test", username: "user", credential: "secret" }])).toEqual([
      { urls: "turn:t.test", username: "user", credential: "secret" },
    ]);
    expect(normalizeScreenShareIceServers([{ urls: "turn:t.test", username: "u".repeat(512), credential: "c".repeat(513) }])).toEqual([
      { urls: "turn:t.test", username: "u".repeat(512) },
    ]);
    expect(normalizeScreenShareIceServers([{ urls: "turn:t.test", username: 1, credential: {} }])).toEqual([{ urls: "turn:t.test" }]);
  });

  it("removes a repeated server by its URLs and username; the credential does not tell two servers apart", () => {
    const result = normalizeScreenShareIceServers([
      { urls: "turn:t.test", username: "a", credential: "one" },
      { urls: "turn:t.test", username: "a", credential: "two" },
      { urls: "turn:t.test", username: "b", credential: "one" },
    ]);
    expect(result).toEqual([
      { urls: "turn:t.test", username: "a", credential: "one" },
      { urls: "turn:t.test", username: "b", credential: "one" },
    ]);
  });

  it("keeps at most 8 servers, in order", () => {
    const configured = Array.from({ length: 12 }, (_, i) => ({ urls: `stun:s${i}.test` }));
    expect(normalizeScreenShareIceServers(configured).map((server) => server.urls)).toEqual(
      configured.slice(0, 8).map((server) => server.urls),
    );
  });
});
