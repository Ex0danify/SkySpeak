import { describe, expect, it } from "vitest";
import { cmd, enter, startSession, WELCOME_CHANNELS } from "../../../test/support/tsSessionScript.js";
import { directorySnapshot } from "./directoryMapping.js";

describe("directorySnapshot", () => {
  it("hands the session on in TSClient's field names", () => {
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
    const snapshot = directorySnapshot(session);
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
