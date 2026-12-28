import { describe, expect, it, vi } from "vitest";
import { type ActivityStage, playActivity } from "../scripts/captures/activityScript.js";
import { queryParams } from "../scripts/captures/serverAdmin.js";
import type { CommandRequest } from "../src/lib/teamspeak/command/commandTracker.js";
import { WITNESS_VOICE_FRAMES } from "../src/lib/teamspeak/testing/index.js";

interface World {
  stage: ActivityStage;
  witnessSent: string[];
  voiceSent: Uint8Array[];
  adminSent: string[];
  guests: { disconnect: ReturnType<typeof vi.fn> }[];
  channelNames(): string[];
}

/** A witness and an administrator that only keep a list of channels, which is all the script reads back. */
function createWorld(options: { refuse?: (request: CommandRequest) => boolean } = {}): World {
  const channels = [
    { id: 10n, name: "Capture first" },
    { id: 11n, name: "Capture second" },
  ];
  const witnessSent: string[] = [];
  const voiceSent: Uint8Array[] = [];
  const adminSent: string[] = [];
  const guests: World["guests"] = [];
  const params = (request: CommandRequest) => queryParams(request.params);
  const witness = {
    clientId: 3,
    sendVoice: (frame: Uint8Array) => void voiceSent.push(frame),
    session: { self: { channelId: 1n }, channels: () => channels },
    command: async (request: CommandRequest) => {
      witnessSent.push(request.name);
      if (options.refuse?.(request)) throw new Error("insufficient client permissions");
      return [];
    },
  };
  const admin = async (request: CommandRequest) => {
    adminSent.push(request.name);
    if (options.refuse?.(request)) throw new Error("insufficient client permissions");
    const { channel_name: name, cid } = params(request);
    if (request.name === "channelcreate") channels.push({ id: 20n, name: String(name) });
    if (request.name === "channeledit") channels.find((channel) => String(channel.id) === cid)!.name = String(name);
    if (request.name === "channeldelete")
      channels.splice(
        channels.findIndex((channel) => String(channel.id) === cid),
        1,
      );
    return [];
  };
  const joinClient = async () => {
    const guest = { clientId: 40 + guests.length, disconnect: vi.fn(async () => undefined) };
    guests.push(guest);
    return guest;
  };
  return {
    stage: { witness: witness as unknown as ActivityStage["witness"], admin, joinClient, pauseMs: 0 },
    witnessSent,
    voiceSent,
    adminSent,
    guests,
    channelNames: () => channels.map((channel) => channel.name),
  };
}

const recorder = { clientId: 9, session: { self: { channelId: 1n } } } as unknown as Parameters<typeof playActivity>[0];

describe("queryParams", () => {
  it("takes booleans as 0 and 1 and bigints as text, and leaves out what is not set", () => {
    expect(queryParams({ cid: 7n, force: true, quiet: false, cpw: undefined, empty: null, name: "a b" })).toEqual({
      cid: "7",
      force: 1,
      quiet: 0,
      name: "a b",
    });
  });

  it("reads a list of pairs like an object", () => {
    expect(
      queryParams([
        ["clid", 5],
        ["reasonid", 4],
      ]),
    ).toEqual({ clid: 5, reasonid: 4 });
  });
});

describe("playActivity", () => {
  it("lets the witness and the administrator act in turn and leaves the server as it was", async () => {
    const world = createWorld();

    expect(await playActivity(recorder, world.stage)).toEqual([]);

    expect(world.witnessSent).toEqual(["clientupdate", "sendtextmessage", "clientpoke", "clientmove", "clientmove", "clientupdate"]);
    expect(world.voiceSent).toEqual(WITNESS_VOICE_FRAMES);
    expect(world.adminSent).toEqual([
      "clientmove",
      "clientmove",
      "clientmove",
      "clientkick",
      "clientkick",
      "channelcreate",
      "channeledit",
      "channelmove",
      "channeldelete",
    ]);
    expect(world.channelNames()).toEqual(["Capture first", "Capture second"]);
    expect(world.guests).toHaveLength(2);
  });

  it("hands a refused poke to the administrator", async () => {
    const world = createWorld({ refuse: (request) => request.name === "clientpoke" && world.adminSent.length === 0 });

    expect(await playActivity(recorder, world.stage)).toEqual([]);

    expect(world.adminSent[0]).toBe("clientpoke");
  });

  it("goes on after a failed step, reports it and still removes what it made", async () => {
    const world = createWorld({ refuse: (request) => request.name === "clientkick" || request.name === "channelmove" });

    const failed = await playActivity(recorder, world.stage);

    expect(failed).toEqual([
      expect.stringContaining("a client is moved, kicked from its channel and from the server: insufficient client permissions"),
      expect.stringContaining("a channel is created, edited, moved and deleted: insufficient client permissions"),
    ]);
    // The kicked client is disconnected anyway, and the channel the script left behind is deleted.
    expect(world.guests[1].disconnect).toHaveBeenCalled();
    expect(world.channelNames()).toEqual(["Capture first", "Capture second"]);
  });
});
