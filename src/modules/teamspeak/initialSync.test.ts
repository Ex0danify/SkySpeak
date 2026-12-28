import { describe, expect, it, vi } from "vitest";
import { generateIdentity, TeamSpeakServerError } from "../../lib/teamspeak/index.js";
import { FakeBackend, silentLogger } from "../../../test/support/fakeTsBackend.js";
import { runInitialSync } from "./initialSync.js";

function fixture(channel: bigint) {
  const backend = new FakeBackend({
    transportTarget: { host: "voice.example.invalid", port: 9987 },
    serverHost: "voice.example.invalid",
    nickname: "Test",
    identity: generateIdentity(0),
  });
  backend.channel = channel;
  const logger = { ...silentLogger, info: vi.fn(), warn: vi.fn() };
  const run = (preferredChannelId: () => bigint) => runInitialSync(backend, { clientId: 56, logger, preferredChannelId });
  return { backend, logger, run };
}

describe("runInitialSync", () => {
  it("subscribes to every channel before it loads the directory", async () => {
    const { backend, run } = fixture(1n);
    const steps: string[] = [];
    backend.onCommand = async (text) => {
      steps.push(text);
      return [];
    };
    backend.syncDirectory = async () => {
      steps.push("syncDirectory");
    };
    await run(() => 0n);
    expect(steps).toEqual(["channelsubscribeall", "syncDirectory"]);
  });

  it("keeps the channel the server chose on the first connect", async () => {
    const { backend, run } = fixture(4n);
    expect(await run(() => 0n)).toBe(4n);
    expect(backend.commands).toEqual(["channelsubscribeall"]);
  });

  it("moves back to the preferred channel", async () => {
    const { backend, run } = fixture(1n);
    expect(await run(() => 7n)).toBe(7n);
    expect(backend.commands).toEqual(["channelsubscribeall", "clientmove clid=56 cid=7"]);
  });

  it("takes a move the server reported during the sync", async () => {
    const { backend, run } = fixture(1n);
    let preferred = 7n;
    backend.syncDirectory = async () => {
      preferred = 1n;
    };
    expect(await run(() => preferred)).toBe(1n);
    expect(backend.commands).toEqual(["channelsubscribeall"]);
  });

  it("stays where the server put it when the preferred channel is refused", async () => {
    const { backend, logger, run } = fixture(1n);
    backend.onCommand = async (text) => {
      if (text.startsWith("clientmove")) throw new TeamSpeakServerError({ id: 768, serverMessage: "invalid channelID" });
      return [];
    };
    expect(await run(() => 7n)).toBe(1n);
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ channelId: "7" }),
      "Previous TeamSpeak channel could not be restored",
    );
  });

  it("goes on after a failed subscribe or directory load", async () => {
    const { backend, logger, run } = fixture(1n);
    backend.onCommand = async (text) => {
      if (text === "channelsubscribeall") throw new Error("flooded");
      return [];
    };
    backend.syncDirectory = async () => {
      throw new TeamSpeakServerError({ id: 2568, serverMessage: "insufficient client permissions", failedPermissionId: 143 });
    };
    expect(await run(() => 7n)).toBe(7n);
    expect(logger.warn).toHaveBeenCalledWith(expect.anything(), "Could not subscribe to all TeamSpeak channels");
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ failureCode: "DIRECTORY_SNAPSHOT_UNAVAILABLE", failedPermissionId: 143 }),
      "TeamSpeak directory snapshot unavailable",
    );
    expect(backend.commands).toContain("clientmove clid=56 cid=7");
  });
});
