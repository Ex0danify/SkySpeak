import { describe, expect, it } from "vitest";
import { hashPassword } from "../handshake/clientInit.js";
import { buildCommand } from "../wire/commandText.js";
import {
  channelAddPermission,
  channelCreate,
  channelDelete,
  channelEdit,
  channelInfo,
  channelMove,
  channelPermissionList,
} from "./channelCommands.js";
import type { CommandRequest } from "./commandTracker.js";

const text = (request: CommandRequest) => buildCommand(request.name, request.params, request);

describe("channel command builders", () => {
  it("creates a channel with only what it is given", () => {
    expect(text(channelCreate({ name: "Raid 1" }))).toBe("channelcreate channel_name=Raid\\s1");
    expect(text(channelCreate({ name: "Raid 1", type: "temporary" }))).toBe("channelcreate channel_name=Raid\\s1");
    expect(text(channelCreate({ name: "Sub", type: "permanent" }, 4n))).toBe(
      "channelcreate channel_name=Sub channel_flag_permanent=1 channel_flag_semi_permanent=0 cpid=4",
    );
    expect(text(channelCreate({ name: "[cspacer1]Games", type: "permanent", order: 7n }))).toBe(
      "channelcreate channel_name=[cspacer1]Games channel_flag_permanent=1 channel_flag_semi_permanent=0 channel_order=7",
    );
  });

  it("writes both type flags, whatever the type", () => {
    expect(text(channelEdit(3n, { type: "semiPermanent" }))).toBe(
      "channeledit cid=3 channel_flag_permanent=0 channel_flag_semi_permanent=1",
    );
    expect(text(channelEdit(3n, { type: "temporary" }))).toBe("channeledit cid=3 channel_flag_permanent=0 channel_flag_semi_permanent=0");
  });

  it("hashes a password and sends an empty one to remove it", () => {
    expect(text(channelEdit(3n, { password: "pw" }))).toBe(`channeledit cid=3 channel_password=${hashPassword("pw")}`);
    expect(text(channelEdit(3n, { password: "" }))).toBe("channeledit cid=3 channel_password=");
  });

  it("sets a limit together with the flag that makes it count", () => {
    expect(text(channelEdit(3n, { maxClients: 5 }))).toBe("channeledit cid=3 channel_maxclients=5 channel_flag_maxclients_unlimited=0");
    expect(text(channelEdit(3n, { maxClients: 0 }))).toBe("channeledit cid=3 channel_maxclients=0 channel_flag_maxclients_unlimited=0");
    expect(text(channelEdit(3n, { maxClients: null }))).toBe("channeledit cid=3 channel_maxclients=-1 channel_flag_maxclients_unlimited=1");
  });

  it("edits the rest in a fixed order", () => {
    expect(text(channelEdit(3n, { neededTalkPower: 50, codecQuality: 10, codec: 5, name: "Music", makeDefault: true, order: 0n }))).toBe(
      "channeledit cid=3 channel_name=Music channel_codec=5 channel_codec_quality=10 channel_flag_default=1 channel_needed_talk_power=50 channel_order=0",
    );
  });

  it("refuses what no server takes", () => {
    expect(() => channelEdit(3n, {})).toThrow(/at least one/);
    expect(() => channelEdit(3n, { name: "  " })).toThrow(/needs a name/);
    expect(() => channelCreate({ name: "" })).toThrow(/needs a name/);
    expect(() => channelEdit(3n, { codecQuality: 11 })).toThrow(/codec quality/);
    expect(() => channelEdit(3n, { maxClients: -1 })).toThrow(/client limit/);
    expect(() => channelEdit(3n, { maxClients: 1.5 })).toThrow(/client limit/);
    expect(() => channelEdit(-1n, { name: "x" })).toThrow(/channel id/);
    expect(() => channelAddPermission(3n, "", 1)).toThrow(/needs a name/);
  });

  it("moves, deletes and reads a channel", () => {
    expect(text(channelMove(7n, 4n))).toBe("channelmove cid=7 cpid=4 order=0");
    expect(text(channelMove(7n, 0n, 9n))).toBe("channelmove cid=7 cpid=0 order=9");
    expect(text(channelDelete(7n, false))).toBe("channeldelete cid=7 force=0");
    expect(text(channelDelete(7n, true))).toBe("channeldelete cid=7 force=1");
    expect(text(channelInfo(7n))).toBe("channelinfo cid=7");
    expect(text(channelPermissionList(7n))).toBe("channelpermlist cid=7 -permsid");
    expect(text(channelAddPermission(7n, "i_channel_needed_join_power", 50))).toBe(
      "channeladdperm cid=7 permsid=i_channel_needed_join_power permvalue=50",
    );
  });
});
