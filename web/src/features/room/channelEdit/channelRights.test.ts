import { describe, expect, it } from "vitest";
import { canEditChannel, channelRights } from "@/features/room/channelEdit/channelRights";

const grant = (...names: string[]) => names.map((name) => ({ name, value: 1 }));

// What a TeamSpeak 6 server reports to a guest of its default groups.
const GUEST = [
  ...grant(
    "b_channel_create_temporary",
    "b_channel_create_with_topic",
    "b_channel_create_with_password",
    "b_channel_create_modify_with_codec_opusvoice",
    "b_channel_create_with_maxclients",
    "b_channel_create_with_needed_talk_power",
  ),
  { name: "i_channel_create_modify_with_codec_maxquality", value: 7 },
];

describe("channelRights", () => {
  it("holds nothing the server did not report", () => {
    const rights = channelRights([]);
    expect(rights.createTypes).toEqual([]);
    expect(rights.codecs).toEqual([]);
    expect(rights.maxQuality).toBe(0);
    expect(rights.delete).toBe(false);
    expect(canEditChannel(rights)).toBe(false);
  });

  it("lets a guest create a temporary channel at the top level, with a password and a limit, in voice quality up to 7", () => {
    const rights = channelRights(GUEST);
    expect(rights.createTypes).toEqual(["temporary"]);
    expect(rights.createChild).toBe(false);
    expect(rights.createWith).toEqual({ password: true, maxClients: true, talkPower: true, order: false, makeDefault: false });
    expect(rights.codecs).toEqual([4]);
    expect(rights.maxQuality).toBe(7);
    expect(canEditChannel(rights)).toBe(false);
    expect(rights.delete).toBe(false);
  });

  it("lists the lifetimes permanent first, and reads each modify right by its name", () => {
    const rights = channelRights([
      ...grant("b_channel_create_semi_permanent", "b_channel_create_temporary", "b_channel_create_permanent", "b_channel_create_child"),
      ...grant("b_channel_modify_name", "b_channel_modify_make_semi_permanent", "b_channel_modify_make_permanent"),
      ...grant("b_channel_create_modify_with_codec_opusmusic", "b_channel_create_modify_with_codec_opusvoice"),
      ...grant("b_channel_delete_temporary"),
      { name: "i_channel_create_modify_with_codec_maxquality", value: 25 },
    ]);
    expect(rights.createTypes).toEqual(["permanent", "semiPermanent", "temporary"]);
    expect(rights.createChild).toBe(true);
    expect(rights.modify).toMatchObject({ name: true, password: false, order: false, types: ["permanent", "semiPermanent"] });
    expect(rights.codecs).toEqual([4, 5]);
    expect(rights.maxQuality).toBe(10);
    expect(rights.delete).toBe(true);
    expect(canEditChannel(rights)).toBe(true);
  });

  it("does not count a right that was reported as 0, nor the right to reorder as one to edit", () => {
    const rights = channelRights([{ name: "b_channel_modify_name", value: 0 }, ...grant("b_channel_modify_sortorder")]);
    expect(rights.modify.name).toBe(false);
    expect(rights.modify.order).toBe(true);
    expect(canEditChannel(rights)).toBe(false);
  });
});
