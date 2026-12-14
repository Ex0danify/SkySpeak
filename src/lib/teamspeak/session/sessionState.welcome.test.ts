import { describe, expect, it } from "vitest";
import { hasSessions, loadServerCommands, SESSION_FILES } from "../../../../test/support/tsCaptureFixtures.js";
import { cmd, enter, startSession, WELCOME_CHANNELS } from "../../../../test/support/tsSessionScript.js";
import { CommandTracker } from "../command/commandTracker.js";
import { PacketType } from "../transport/packetTypes.js";
import { parseCommand } from "../wire/commandText.js";
import type { SessionEvent } from "./sessionEvents.js";
import { SessionState } from "./sessionState.js";

const types = (events: SessionEvent[]) => events.map((event) => event.type);

describe("welcome", () => {
  it("completes after the channel list end and our own enter view, TS6 order", () => {
    const { session, feed } = startSession(5);
    for (const text of WELCOME_CHANNELS) expect(feed(text)).toEqual([]);
    expect(session.welcomeComplete).toBe(false);
    expect(types(feed(enter(5, 1, "Me")))).toEqual(["clientEnter", "welcomeComplete"]);
    expect(session.welcomeComplete).toBe(true);
    expect(session.self).toMatchObject({ clientId: 5, channelId: 1n, client: { nickname: "Me" } });
  });

  it("completes with the channel list end when our enter view came first, TS3 order", () => {
    const { session, feed } = startSession(5);
    feed(WELCOME_CHANNELS[0]);
    expect(types(feed(enter(5, 1, "Me")))).toEqual(["clientEnter"]);
    expect(types(feed("channellistfinished"))).toEqual(["welcomeComplete"]);
    expect(types(feed(enter(6, 1, "Other")))).toEqual(["clientEnter"]);
    expect(session.welcomeComplete).toBe(true);
  });

  it("takes our id from aclid only, a client with our nickname is someone else", () => {
    const { session, feed } = startSession(5);
    for (const text of WELCOME_CHANNELS) feed(text);
    // The SDK took the first enter view with a matching nickname for its own.
    expect(types(feed(enter(4, 3, "Me")))).toEqual(["clientEnter"]);
    expect(session.welcomeComplete).toBe(false);
    expect(session.self.client).toBeUndefined();
    feed(enter(5, 1, "Me1"));
    expect(session.self).toMatchObject({ clientId: 5, channelId: 1n });
  });

  it("does not complete before start", () => {
    const session = new SessionState();
    const apply = (text: string) => {
      const command = parseCommand(text);
      return session.apply({ name: command.name!, flags: [], rows: command.rows, low: false });
    };
    apply(enter(0, 1, "nobody"));
    expect(apply("channellistfinished")).toEqual([]);
    expect(session.self.clientId).toBe(0);
    session.start({}, 7);
    expect(() => session.start({}, 7)).toThrow(/already started/);
  });

  it("gives every row of a batched enter view the leading fields", () => {
    const { session, feed } = startSession(5);
    const events = feed(
      cmd(
        "notifycliententerview",
        { cfid: 0, ctid: 3, reasonid: 2, clid: 8, client_nickname: "A", client_servergroups: "6,9" },
        { clid: 5, client_nickname: "Me", client_away: 1, client_away_message: "brb" },
      ),
    );
    expect(events).toMatchObject([
      { type: "clientEnter", client: { id: 8, channelId: 3n, serverGroups: [6, 9] }, reasonId: 2, fromChannelId: 0n },
      { type: "clientEnter", client: { id: 5, channelId: 3n, away: true, awayMessage: "brb" }, reasonId: 2 },
    ]);
    expect(session.client(8)!.properties.ctid).toBeUndefined();
  });

  it("keeps the server properties of initserver", () => {
    const { session } = startSession(5, {
      virtualserver_name: "Home",
      virtualserver_codec_encryption_mode: "2",
      virtualserver_maxclients: "32",
      pv: "8",
    });
    expect(session.server).toMatchObject({ name: "Home", codecEncryptionMode: 2, maxClients: 32 });
    expect(session.server.properties.pv).toBe("8");
  });

  it("gives a snapshot in the gateway's shape", () => {
    const { session, feed } = startSession(5);
    for (const text of WELCOME_CHANNELS) feed(text);
    feed(
      enter(5, 2, "Me", {
        client_database_id: 77,
        client_servergroups: "8",
        client_channel_group_id: 4,
        client_input_muted: 1,
        client_is_channel_commander: 1,
      }),
    );
    feed(cmd("notifychanneledited", { cid: 2, channel_topic: "Topic" }));
    const snapshot = session.snapshot();
    expect(snapshot.channels).toContainEqual({
      id: 2n,
      parentID: 1n,
      order: 0n,
      name: "Talk",
      description: "Topic",
      hasPassword: false,
      isDefault: false,
    });
    expect(snapshot.clients).toEqual([
      {
        id: 5,
        nickname: "Me",
        uid: "",
        databaseId: 77n,
        serverGroups: ["8"],
        channelGroupId: 4,
        channelID: 2n,
        type: 0,
        away: false,
        awayMessage: "",
        inputMuted: true,
        outputMuted: false,
        channelCommander: true,
        streaming: false,
      },
    ]);
    // Plain copies, changing them does not touch the session.
    snapshot.clients[0].serverGroups.push("1");
    expect(session.client(5)!.serverGroups).toEqual([8]);
  });
});

// The recorder connects a second client and creates three channels before it records, see its server state.
describe.skipIf(!hasSessions)("captured welcomes", () => {
  it.each(SESSION_FILES)("replays %s through the tracker", (file) => {
    const commands = loadServerCommands(file).filter((text) => !text.startsWith("initiv"));
    // Up to our own leave, which would empty the session again.
    const leave = commands.findIndex((text) => text.startsWith("notifyclientleftview "));
    const [initServer, ...rest] = leave < 0 ? commands : commands.slice(0, leave);
    const start = parseCommand(initServer).rows[0];
    const session = new SessionState();
    session.start(start, Number(start.aclid));
    const events: SessionEvent[] = [];
    // The real path: the tracker drops answers to commands we did not send and hands on the rest.
    const tracker = new CommandTracker(
      { sendCommand: () => undefined },
      { notification: (command) => events.push(...session.apply(command)) },
    );
    for (const text of rest) tracker.receive({ type: PacketType.command, flags: 0, payload: Buffer.from(text) });

    expect(session.welcomeComplete).toBe(true);
    expect(events.findIndex((event) => event.type === "welcomeComplete")).toBeGreaterThan(0);
    // A server can also list query logins, such as the one that created the channels.
    const people = session.clients().filter((client) => client.type === 0);
    expect(people.map((client) => client.nickname).sort()).toEqual(["Capture Recorder", "Capture Witness"]);
    const home = session.channels().find((channel) => channel.isDefault)!;
    expect(session.self.channelId).toBe(home.id);
    // The second channel was created below the default one, ahead of the first.
    const top = session.children(0n);
    expect(top.map((channel) => channel.name)).toEqual([home.name, "Capture second", "Capture first"]);
    expect(session.children(top[2].id).map((channel) => channel.name)).toEqual(["Capture child"]);
    expect(session.serverGroups.size).toBeGreaterThan(0);
    expect(session.channelGroups.size).toBe(8);
    // channelsubscribeall answered for every channel but our own.
    expect(
      session
        .channels()
        .filter((channel) => !channel.subscribed)
        .map((channel) => channel.id),
    ).toEqual([home.id]);
    expect(session.server.name).not.toBe("");
    const unapplied = events.flatMap((event) => (event.type === "notification" ? [event.command.name] : []));
    expect(unapplied).toEqual([]);
  });
});
