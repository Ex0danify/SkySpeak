import { describe, expect, it, vi } from "vitest";
import { FakeTSClient } from "../../../../test/support/fakeTsClient.js";
import { useGateway } from "../../../../test/support/gateway.js";
import { joinVoice } from "../../../../test/support/voice.js";
import type { TSClientEvents } from "../../teamspeak/teamSpeakClient.js";

const gateways = useGateway();

const IN_ORDER = [
  // Directory
  "directorySnapshot",
  "clientEnter",
  "clientLeave",
  "clientMoved",
  "clientUpdated",
  // Screen share and audio
  "streamNotification",
  "voiceData",
  // Chat
  "textMessage",
  "poked",
  // Rights and groups
  "permissionsChanged",
  "groupsChanged",
  "groupChanged",
  // Connection
  "kicked",
  "disconnected",
] satisfies (keyof TSClientEvents)[];

describe("admitting a browser", () => {
  it("subscribes to every TeamSpeak event, in this order, before it connects", async () => {
    const connect = FakeTSClient.prototype.connect;
    let subscribed: (string | symbol)[] = [];
    vi.spyOn(FakeTSClient.prototype, "connect").mockImplementation(function (this: FakeTSClient) {
      subscribed = this.eventNames().flatMap((name) => Array<string | symbol>(this.listenerCount(name)).fill(name));
      return connect.call(this);
    });

    await joinVoice(await gateways.start(), { nickname: "alice" });

    expect(subscribed).toEqual(IN_ORDER);
  });
});
