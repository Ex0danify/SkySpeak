import { describe, expect, it } from "vitest";
import { TeamSpeakServerError } from "../../../lib/teamspeak/index.js";
import { channelLog } from "../../../../test/support/fakeTsFiles.js";
import { FakeTeamSpeakServer } from "../../../../test/support/fakeTsClient.js";
import { type Gateway, useGateway } from "../../../../test/support/gateway.js";
import { ask, errorOf, joinVoice } from "../../../../test/support/voice.js";

const gateways = useGateway();

const newServer = () =>
  new FakeTeamSpeakServer({
    channels: [
      { id: 1n, name: "Lobby" },
      { id: 2n, name: "Games" },
      { id: 3n, name: "Raid", parentId: 2n },
      { id: 4n, name: "Deep", parentId: 3n },
      { id: 5n, name: "Music" },
    ],
  });

/** A session with the rights to change the channel tree. */
async function admin(setup: (gateway: Gateway) => void = () => {}) {
  const gateway = await gateways.start({ ts: newServer() });
  setup(gateway);
  const session = await joinVoice(gateway, { nickname: "alice" });
  gateway.ts.adminUids.add(session.client.uid);
  return { gateway, session };
}

const channelNames = (message: Record<string, unknown>) => (message.channels as { name: string }[]).map((channel) => channel.name);

describe("changing the channel tree", () => {
  it("creates a channel below a parent and tells the browser the new tree", async () => {
    const { session } = await admin();
    const after = session.socket.mark();
    const payload = { name: "Raid 2", parentId: "2", channelType: "permanent", password: "pw", maxClients: 5, neededTalkPower: 10 };
    expect(await ask(session, "createChannel", payload, "c1")).toEqual({ type: "commandCompleted", requestId: "c1" });
    expect(channelLog(session.client)).toEqual([
      {
        action: "create",
        parentId: 2n,
        settings: { name: "Raid 2", type: "permanent", password: "pw", maxClients: 5, neededTalkPower: 10 },
      },
    ]);
    const list = await session.socket.waitForMessage(
      (message) => message.type === "channelList" && channelNames(message).includes("Raid 2"),
      {
        after,
      },
    );
    expect(channelNames(list)).toContain("Raid 2");
  });

  it("creates at the top level, in a place when one is named", async () => {
    const { session } = await admin();
    await ask(session, "createChannel", { name: "[cspacer1]Games", order: "2" });
    expect(channelLog(session.client)).toEqual([{ action: "create", parentId: 0n, settings: { name: "[cspacer1]Games", order: 2n } }]);
  });

  it("names the first place too, since a channel without a place goes behind its siblings", async () => {
    const { session } = await admin();
    await ask(session, "createChannel", { name: "First", order: "0" });
    await ask(session, "createChannel", { name: "Last" });
    expect(channelLog(session.client)).toEqual([
      { action: "create", parentId: 0n, settings: { name: "First", order: 0n } },
      { action: "create", parentId: 0n, settings: { name: "Last" } },
    ]);
    const names = [...session.client.server.channels.values()].map((channel) => channel.name);
    expect(names.at(0)).toBe("First");
    expect(names.at(-1)).toBe("Last");
  });

  it("edits the settings in one command and the join power in another, which goes first", async () => {
    const { session } = await admin();
    await ask(session, "editChannel", { channelId: "2", name: "Gaming", codec: 5, codecQuality: 10, maxClients: null, makeDefault: true });
    await ask(session, "editChannel", { channelId: "2", neededJoinPower: 50 });
    await ask(session, "editChannel", { channelId: "2", password: "", neededJoinPower: 0 });
    expect(channelLog(session.client)).toEqual([
      { action: "edit", id: 2n, settings: { name: "Gaming", codec: 5, codecQuality: 10, maxClients: null, makeDefault: true } },
      { action: "joinPower", id: 2n, power: 50 },
      { action: "joinPower", id: 2n, power: 0 },
      { action: "edit", id: 2n, settings: { password: "" } },
    ]);
  });

  it("moves to another parent with one command and among the same siblings with the other", async () => {
    const { session } = await admin();
    await ask(session, "moveChannel", { channelId: "3", parentId: "0", order: "5" });
    await ask(session, "moveChannel", { channelId: "5", parentId: "0", order: "1" });
    await ask(session, "moveChannel", { channelId: "5", parentId: "0" });
    expect(channelLog(session.client)).toEqual([
      { action: "move", id: 3n, parentId: 0n, order: 5n },
      { action: "reorder", id: 5n, order: 1n },
      { action: "reorder", id: 5n, order: 0n },
    ]);
  });

  it("refuses to move a channel below itself or one of its subchannels", async () => {
    const { session } = await admin();
    for (const parentId of ["2", "3", "4"]) {
      expect(errorOf(await ask(session, "moveChannel", { channelId: "2", parentId })), parentId).toMatchObject({
        code: "CHANNEL_MOVE_INTO_ITSELF",
      });
    }
    expect(channelLog(session.client)).toEqual([]);
  });

  it("forces a delete only when someone is in the channel or below it", async () => {
    const { gateway, session } = await admin((started) => {
      started.ts.addMember("bob", 4n);
    });
    await ask(session, "deleteChannel", { channelId: "5" });
    await ask(session, "deleteChannel", { channelId: "2" });
    expect(channelLog(session.client)).toEqual([
      { action: "delete", id: 5n, force: false },
      { action: "delete", id: 2n, force: true },
    ]);
    expect([...gateway.ts.channels.keys()]).toEqual([1n]);
  });

  it("answers a details request with the channel's settings and nothing else", async () => {
    const { session } = await admin();
    expect(await ask(session, "getChannelDetails", { channelId: "2" }, "d1")).toEqual({
      type: "channelDetails",
      requestId: "d1",
      channelId: "2",
      details: {
        type: "permanent",
        isDefault: false,
        hasPassword: false,
        codec: 4,
        codecQuality: 5,
        maxClients: null,
        neededTalkPower: 0,
        neededJoinPower: 0,
      },
    });
    expect(session.socket.messages.filter((message) => message.requestId === "d1")).toHaveLength(1);
  });

  it("answers CHANNEL_NOT_FOUND for a channel, parent or place that is not in the tree", async () => {
    const { session } = await admin();
    const requests: [string, Record<string, unknown>][] = [
      ["createChannel", { name: "Raid", parentId: "99" }],
      ["createChannel", { name: "Raid", order: "99" }],
      ["editChannel", { channelId: "99", name: "Raid" }],
      ["moveChannel", { channelId: "99", parentId: "0" }],
      ["moveChannel", { channelId: "3", parentId: "99" }],
      ["moveChannel", { channelId: "3", parentId: "0", order: "99" }],
      ["deleteChannel", { channelId: "99" }],
      ["getChannelDetails", { channelId: "99" }],
    ];
    for (const [type, payload] of requests) {
      expect(errorOf(await ask(session, type, payload)), `${type} ${JSON.stringify(payload)}`).toMatchObject({ code: "CHANNEL_NOT_FOUND" });
    }
    expect(channelLog(session.client)).toEqual([]);
  });

  it("names what the server refuses about the request", async () => {
    const { gateway, session } = await admin();
    expect(errorOf(await ask(session, "editChannel", { channelId: "5", name: "Lobby" }))).toMatchObject({ code: "CHANNEL_NAME_IN_USE" });
    const refusals: [number, string][] = [
      [774, "CHANNEL_DEFAULT_NOT_PERMANENT"],
      [775, "CHANNEL_SETTINGS_CONFLICT"],
      [776, "CHANNEL_PARENT_NOT_PERMANENT"],
      [1541, "CHANNEL_NAME_TOO_LONG"],
    ];
    for (const [id, code] of refusals) {
      gateway.ts.failNext("channels", new TeamSpeakServerError({ id, serverMessage: "refused" }));
      expect(errorOf(await ask(session, "editChannel", { channelId: "5", codec: 5 })), code).toMatchObject({ code });
    }
  });

  it("passes on the refusal of a session without the rights, with the permission the server named", async () => {
    const gateway = await gateways.start({ ts: newServer() });
    const session = await joinVoice(gateway, { nickname: "guest" });
    expect(errorOf(await ask(session, "deleteChannel", { channelId: "5" }))).toMatchObject({ code: "PERMISSION_DENIED" });
    gateway.ts.failNext(
      "channels",
      new TeamSpeakServerError({ id: 2568, serverMessage: "insufficient client permissions", failedPermissionId: 143 }),
    );
    expect(errorOf(await ask(session, "editChannel", { channelId: "5", name: "x" }))).toMatchObject({
      code: "PERMISSION_DENIED",
      params: { permission: "i_channel_join_power" },
    });
    expect(channelLog(session.client)).toEqual([]);
  });
});
