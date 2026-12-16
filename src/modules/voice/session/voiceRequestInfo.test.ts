import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { readUserAgent, resolveWebRtcPublicHost } from "./voiceRequestInfo.js";

function request(headers: IncomingMessage["headers"], remoteAddress?: string): IncomingMessage {
  return { headers, socket: { remoteAddress } } as unknown as IncomingMessage;
}

describe("resolveWebRtcPublicHost", () => {
  it.each([
    [
      "origin wins over forwarded host and host",
      { origin: "https://a.example:8443", "x-forwarded-host": "b.example", host: "c.example" },
      "a.example",
    ],
    ["forwarded host wins over host", { "x-forwarded-host": "b.example:3040", host: "c.example" }, "b.example"],
    ["host is the last fallback", { host: "c.example:3040" }, "c.example"],
    ['origin "null" is skipped', { origin: "null", host: "c.example" }, "c.example"],
    ["first entry of a comma list", { "x-forwarded-host": "b.example, proxy.example" }, "b.example"],
    ["unparseable origin falls through", { origin: "http://", host: "c.example" }, "c.example"],
    ["ipv6 literal keeps brackets", { host: "[::1]:3040" }, "[::1]"],
    ["nothing usable", {}, undefined],
  ] as const)("%s", (_name, headers, expected) => {
    expect(resolveWebRtcPublicHost(request({ ...headers }), true)).toBe(expected);
  });

  it("ignores the forwarded host without a trusted proxy", () => {
    const headers = { "x-forwarded-host": "evil.example", host: "c.example:3040" };
    expect(resolveWebRtcPublicHost(request(headers), false)).toBe("c.example");
    expect(resolveWebRtcPublicHost(request(headers), true)).toBe("evil.example");
  });

  it("still uses origin and host without a trusted proxy", () => {
    expect(resolveWebRtcPublicHost(request({ origin: "https://a.example", host: "c.example" }), false)).toBe("a.example");
    expect(resolveWebRtcPublicHost(request({ "x-forwarded-host": "b.example" }), false)).toBeUndefined();
  });
});

describe("readUserAgent", () => {
  it("returns the header as the browser sent it", () => {
    const agent = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
    expect(readUserAgent(request({ "user-agent": agent }))).toBe(agent);
  });

  it("drops control characters, cuts a long value and has nothing for an empty one", () => {
    expect(readUserAgent(request({ "user-agent": "Evil\r\nSet-Cookie: x\u0000" }))).toBe("Evil  Set-Cookie: x");
    expect(readUserAgent(request({ "user-agent": "x".repeat(2000) }))).toHaveLength(512);
    expect(readUserAgent(request({ "user-agent": "  " }))).toBeUndefined();
    expect(readUserAgent(request({}))).toBeUndefined();
  });
});
