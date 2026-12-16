import { describe, expect, it } from "vitest";
import { hasSessions, SESSION_FILES } from "../../../../test/support/tsCaptureFixtures.js";
import { startReplay } from "../../../../test/support/tsCaptureReplay.js";
import { ReasonId, type SessionEvent } from "./sessionEvents.js";

const WITNESS = "Capture Witness";
const RENAMED = "Capture Witness renamed";

function only<T extends SessionEvent["type"]>(events: SessionEvent[], type: T) {
  return events.filter((event): event is Extract<SessionEvent, { type: T }> => event.type === type);
}

/** The witness joins clients, renames, writes, moves, kicks and edits channels while the recorder listens, see the activity script. */
describe.skipIf(!hasSessions)("captured activity of the witness", () => {
  describe.each(SESSION_FILES)("%s", (file) => {
    function replayed() {
      const replay = startReplay(file);
      replay.feed(replay.welcome);
      const home = replay.session.channels().find((channel) => channel.isDefault)!;
      const channelsBefore = replay.session.channels().map((channel) => channel.name);
      replay.events.length = 0;
      replay.feed(replay.activity);
      const channelName = (id: bigint) => (id === home.id ? "home" : replay.session.channel(id)?.name);
      return { ...replay, home, channelsBefore, channelName };
    }

    it("shows who joins and how they leave", () => {
      const { events } = replayed();

      expect(only(events, "clientEnter").map((event) => event.client.nickname)).toEqual(["Capture Visitor", "Capture Guest"]);
      expect(only(events, "clientLeave").map(({ client, reasonId, reasonMessage }) => [client.nickname, reasonId, reasonMessage])).toEqual([
        ["Capture Visitor", ReasonId.leaving, "leaving"],
        ["Capture Guest", ReasonId.kickedFromServer, "capture server kick"],
      ]);
      // A kick names who did it.
      expect(only(events, "clientLeave")[1].invoker).toMatchObject({ uid: expect.any(String) });
    });

    it("follows the rename of the witness and the way back", () => {
      const { events, session } = replayed();

      // TS3 also updates the channel group of the creator of a channel when it enters that channel.
      const renames = only(events, "clientUpdated").filter(({ changed }) => changed.includes("nickname"));
      expect(renames.map(({ client, changed }) => [client.nickname, changed])).toEqual([
        [RENAMED, ["nickname"]],
        [WITNESS, ["nickname"]],
      ]);
      expect(session.clients().some((client) => client.nickname === RENAMED)).toBe(false);
    });

    it("delivers a private message and a poke", () => {
      const { events } = replayed();

      expect(only(events, "textMessage").map(({ targetMode, message }) => [targetMode, message])).toEqual([
        [2, "capture"],
        [1, "capture private message"],
      ]);
      expect(only(events, "textMessage")[1].invoker.name).toBe(RENAMED);
      expect(only(events, "poked")).toEqual([
        { type: "poked", message: "capture poke", invoker: expect.objectContaining({ name: RENAMED }) },
      ]);
    });

    it("tells where each client went and why", () => {
      const { events, channelName } = replayed();

      expect(only(events, "clientMoved").map(({ client, reasonId }) => [client.nickname, channelName(client.channelId), reasonId])).toEqual(
        [
          [RENAMED, "Capture first", ReasonId.switched],
          [RENAMED, "home", ReasonId.switched],
          ["Capture Recorder", "Capture second", ReasonId.movedByOther],
          ["Capture Recorder", "home", ReasonId.movedByOther],
          ["Capture Guest", "Capture first", ReasonId.movedByOther],
          ["Capture Guest", "home", ReasonId.kickedFromChannel],
        ],
      );
    });

    it("follows the channel that is created, edited, moved and deleted", () => {
      const { events, session } = replayed();

      const created = only(events, "channelCreated");
      expect(created.map(({ channel }) => [channel.name, channel.parentId])).toEqual([["Capture scratch", 0n]]);
      expect(only(events, "channelEdited").map(({ channel, changed }) => [channel.name, channel.maxClients, [...changed].sort()])).toEqual([
        ["Capture scratch edited", 5, ["maxClients", "name"]],
      ]);
      const first = session.channels().find((channel) => channel.name === "Capture first")!;
      expect(only(events, "channelMoved").map(({ channel, fromParentId }) => [channel.parentId, fromParentId])).toEqual([[first.id, 0n]]);
      expect(only(events, "channelDeleted").map(({ channels }) => channels.map((channel) => channel.name))).toEqual([
        ["Capture scratch edited"],
      ]);
    });

    it("gives every client the channel group of the channel it lands in", () => {
      const { events } = replayed();

      const changes = only(events, "groupChanged");
      expect(changes).toHaveLength(6);
      expect(changes.every((change) => change.kind === "channel" && change.assigned && change.invoker?.id === 0)).toBe(true);
    });

    it("ends where it began, and applies every notification", () => {
      const { events, session, home, channelsBefore } = replayed();

      expect(session.channels().map((channel) => channel.name)).toEqual(channelsBefore);
      const people = session.clients().filter((client) => client.type === 0);
      expect(people.map((client) => [client.nickname, client.channelId === home.id]).sort()).toEqual([
        ["Capture Recorder", true],
        [WITNESS, true],
      ]);
      expect(session.self.channelId).toBe(home.id);
      expect(only(events, "notification").map((event) => event.command.name)).toEqual([]);
    });

    it("ends with our own leave", () => {
      const replay = replayed();
      replay.events.length = 0;

      expect(replay.leave).toContain(`clid=${replay.selfId}`);
      replay.feed([replay.leave]);

      expect(replay.events.map((event) => event.type)).toEqual(["clientLeave", "selfLeft"]);
      expect(only(replay.events, "selfLeft")[0]).toMatchObject({ reasonId: ReasonId.leaving, reasonMessage: "leaving" });
    });
  });
});
