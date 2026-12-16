import { describe, expect, it, vi } from "vitest";
import type { Logger } from "../../../infra/logging/logger.js";
import { announceConnecting } from "./announceConnecting.js";
import type { SessionRecorder } from "./voiceSessionRecorder.js";

const facts = {
  entryId: "w-1",
  nickname: "Ana",
  clientIp: "203.0.113.5",
  channel: "Lobby",
  target: { host: "ts.example.org", port: 9987 },
  userAgent: undefined,
  acceleration: undefined,
};

function setup() {
  const logger = { info: vi.fn() };
  const recorder = { started: vi.fn() };
  return {
    logger,
    recorder,
    run: (extra = {}) => announceConnecting(logger as unknown as Logger, recorder as unknown as SessionRecorder, { ...facts, ...extra }),
  };
}

describe("announceConnecting", () => {
  it("logs and records the session without relay or browser details when there are none", () => {
    const { logger, recorder, run } = setup();
    run();
    expect(logger.info).toHaveBeenCalledWith(
      { entryId: "w-1", nickname: "Ana", clientIp: "203.0.113.5", channel: "Lobby", target: "ts.example.org:9987" },
      "WebClient connecting",
    );
    expect(recorder.started).toHaveBeenCalledWith({ id: "w-1", nickname: "Ana", clientIp: "203.0.113.5", target: "ts.example.org:9987" });
  });

  it("adds the browser and the acceleration relay to both", () => {
    const { logger, recorder, run } = setup();
    run({
      userAgent: "Firefox/140",
      acceleration: { id: "r1", name: "Relay", relayHost: "relay.example.org", relayPort: 39087 },
    });
    expect(logger.info.mock.calls[0]?.[0]).toMatchObject({ relayName: "Relay", relayTarget: "relay.example.org:39087" });
    expect(recorder.started).toHaveBeenCalledWith(
      expect.objectContaining({ userAgent: "Firefox/140", relay: { name: "Relay", target: "relay.example.org:39087" } }),
    );
  });

  it("works without a recorder", () => {
    const logger = { info: vi.fn() };
    expect(() => announceConnecting(logger as unknown as Logger, undefined, facts)).not.toThrow();
    expect(logger.info).toHaveBeenCalledTimes(1);
  });
});
