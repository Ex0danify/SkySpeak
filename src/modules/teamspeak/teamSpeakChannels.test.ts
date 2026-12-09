import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { buildCommand, type CommandRequest, TeamSpeakServerError } from "../../lib/teamspeak/index.js";
import type { TeamSpeakBackend } from "./teamSpeakBackend.js";
import { TeamSpeakChannels } from "./teamSpeakChannels.js";

type Answer = (text: string, backend: EventEmitter) => Record<string, string>[];

/** A backend that records the command text and answers from `answer`. */
function setup(answer: Answer = () => []) {
  const sent: string[] = [];
  const backend = new EventEmitter();
  Object.assign(backend, {
    command: async (request: CommandRequest) => {
      const text = buildCommand(request.name, request.params, request);
      sent.push(text);
      return answer(text, backend);
    },
  });
  return { sent, backend, channels: new TeamSpeakChannels(backend as unknown as TeamSpeakBackend) };
}

const INFO = {
  channel_flag_permanent: "0",
  channel_flag_semi_permanent: "1",
  channel_flag_default: "0",
  channel_flag_password: "1",
  channel_codec: "5",
  channel_codec_quality: "8",
  channel_maxclients: "3",
  channel_flag_maxclients_unlimited: "0",
  channel_needed_talk_power: "30",
};

const permission = (backend: EventEmitter, params: Record<string, string>) =>
  backend.emit("rawNotification", { name: "notifychannelpermlist", params });

describe("TeamSpeakChannels", () => {
  it("sends one command per action, a reorder as an edit of the order", async () => {
    const { sent, channels } = setup();
    await channels.create({ name: "Raid", type: "permanent" }, 4n);
    await channels.edit(7n, { name: "Raid 2" });
    await channels.move(7n, 0n, 9n);
    await channels.reorder(7n, 3n);
    await channels.delete(7n, true);
    await channels.setJoinPower(7n, 50);
    expect(sent).toEqual([
      "channelcreate channel_name=Raid channel_flag_permanent=1 channel_flag_semi_permanent=0 cpid=4",
      "channeledit cid=7 channel_name=Raid\\s2",
      "channelmove cid=7 cpid=0 order=9",
      "channeledit cid=7 channel_order=3",
      "channeldelete cid=7 force=1",
      "channeladdperm cid=7 permsid=i_channel_needed_join_power permvalue=50",
    ]);
  });

  it("reads a channel with the join power its permission list names", async () => {
    const { sent, channels } = setup((text, backend) => {
      if (text.startsWith("channelinfo")) return [INFO];
      permission(backend, { cid: "7", permsid: "i_channel_needed_delete_power", permvalue: "75" });
      permission(backend, { cid: "8", permsid: "i_channel_needed_join_power", permvalue: "99" });
      permission(backend, { cid: "7", permsid: "i_channel_needed_join_power", permvalue: "50" });
      return [];
    });
    expect(await channels.details(7n)).toEqual({
      type: "semiPermanent",
      isDefault: false,
      hasPassword: true,
      codec: 5,
      codecQuality: 8,
      maxClients: 3,
      neededTalkPower: 30,
      neededJoinPower: 50,
    });
    expect(sent).toEqual(["channelinfo cid=7", "channelpermlist cid=7 -permsid"]);
  });

  it("reads no limit from the unlimited flag, and a join power of 0 from a list without one", async () => {
    const { backend, channels } = setup((text) =>
      text.startsWith("channelinfo")
        ? [
            {
              ...INFO,
              channel_flag_permanent: "1",
              channel_flag_maxclients_unlimited: "1",
              channel_maxclients: "5",
              channel_flag_default: "1",
            },
          ]
        : [],
    );
    expect(await channels.details(7n)).toMatchObject({ type: "permanent", isDefault: true, maxClients: null, neededJoinPower: 0 });
    expect(backend.listenerCount("rawNotification")).toBe(0);
  });

  it("leaves the join power unknown when the server refuses the permission list", async () => {
    const { backend, channels } = setup((text) => {
      if (text.startsWith("channelinfo")) return [{}];
      throw new TeamSpeakServerError({ id: 2568, serverMessage: "insufficient client permissions" });
    });
    expect(await channels.details(7n)).toMatchObject({ type: "temporary", codec: 4, codecQuality: 5, neededJoinPower: null });
    expect(backend.listenerCount("rawNotification")).toBe(0);
  });

  it("passes on a failure that is no refusal, and knows nothing of a channel the server does not answer for", async () => {
    const lost = setup((text) => {
      if (text.startsWith("channelinfo")) return [INFO];
      throw new Error("timed out");
    });
    await expect(lost.channels.details(7n)).rejects.toThrow("timed out");
    expect(await setup().channels.details(7n)).toBeUndefined();
  });
});
