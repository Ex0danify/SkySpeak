import { describe, expect, it } from "vitest";
import type { ChannelDetails } from "@/features/session";
import {
  briefType,
  channelName,
  formErrors,
  formSettings,
  initialForm,
  typeChoices,
  visibleControls,
  type ChannelForm,
  type FormSubject,
} from "@/features/room/channelEdit/channelForm";
import { channelRights } from "@/features/room/channelEdit/channelRights";

const ADMIN = channelRights(
  [
    "b_channel_create_child",
    "b_channel_create_permanent",
    "b_channel_create_semi_permanent",
    "b_channel_create_temporary",
    "b_channel_create_with_password",
    "b_channel_create_with_maxclients",
    "b_channel_create_with_needed_talk_power",
    "b_channel_create_with_sortorder",
    "b_channel_create_with_default",
    "b_channel_create_modify_with_codec_opusvoice",
    "b_channel_create_modify_with_codec_opusmusic",
    "b_channel_modify_name",
    "b_channel_modify_password",
    "b_channel_modify_codec",
    "b_channel_modify_codec_quality",
    "b_channel_modify_maxclients",
    "b_channel_modify_needed_talk_power",
    "b_channel_modify_make_default",
    "b_channel_modify_make_permanent",
    "b_channel_modify_make_semi_permanent",
    "b_channel_modify_make_temporary",
  ]
    .map((name) => ({ name, value: 1 }))
    .concat({ name: "i_channel_create_modify_with_codec_maxquality", value: 10 }),
);
const GUEST = channelRights([
  { name: "b_channel_create_temporary", value: 1 },
  { name: "b_channel_create_with_password", value: 1 },
  { name: "b_channel_create_modify_with_codec_opusvoice", value: 1 },
  { name: "i_channel_create_modify_with_codec_maxquality", value: 3 },
]);

const DETAILS: ChannelDetails = {
  type: "permanent",
  isDefault: false,
  hasPassword: false,
  codec: 4,
  codecQuality: 6,
  maxClients: null,
  neededTalkPower: 0,
  neededJoinPower: 0,
};

const subject = (extra: Partial<FormSubject> = {}): FormSubject => ({
  mode: "create",
  name: "",
  details: null,
  siblingNames: new Set(["Lobby", "[cspacer0]---"]),
  topLevel: true,
  ...extra,
});
const editing = (details: Partial<ChannelDetails> = {}, name = "Games") =>
  subject({ mode: "edit", name, details: { ...DETAILS, ...details } });

/** The settings a form yields after `change` was applied to what it opened with. */
function settingsAfter(of: FormSubject, change: Partial<ChannelForm>, rights = ADMIN) {
  const initial = initialForm(of, rights);
  return formSettings({ ...initial, ...change }, initial, of);
}

describe("initialForm", () => {
  it("starts a new channel on the first lifetime the session may create and the server's defaults", () => {
    expect(initialForm(subject(), ADMIN)).toMatchObject({ kind: "channel", name: "", type: "permanent", codec: 4, codecQuality: 5 });
    expect(initialForm(subject(), GUEST)).toMatchObject({ type: "temporary", codecQuality: 3, passwordOn: false, limited: false });
  });

  it("opens an existing channel as the server holds it", () => {
    const form = initialForm(editing({ type: "semiPermanent", hasPassword: true, codec: 5, maxClients: 4, neededTalkPower: 30 }), ADMIN);
    expect(form).toMatchObject({ name: "Games", type: "semiPermanent", passwordOn: true, password: "", codec: 5, limited: true });
    expect(form).toMatchObject({ maxClients: 4, neededTalkPower: 30 });
  });

  it("opens a spacer by alignment and text, not by its bracket code", () => {
    expect(initialForm(editing({}, "[*spacer3]="), ADMIN)).toMatchObject({ kind: "spacer", name: "", align: "repeat", spacerText: "=" });
  });
});

describe("channelName", () => {
  it("trims a channel name", () => {
    expect(channelName({ ...initialForm(subject(), ADMIN), name: "  Raid  " }, subject())).toBe("Raid");
  });

  it("numbers a new spacer past the ones that are there, and leaves the number of an edited one alone", () => {
    const spacer = { ...initialForm(subject(), ADMIN), kind: "spacer", align: "center", spacerText: " --- " } as const;
    expect(channelName(spacer, subject())).toBe("[cspacer1]---");
    expect(channelName({ ...spacer, spacerText: "Games" }, editing({}, "[cspacer9]---"))).toBe("[cspacer9]Games");
  });
});

describe("formErrors", () => {
  const form = (change: Partial<ChannelForm>, of = subject()) => ({ ...initialForm(of, ADMIN), ...change });

  it("asks for a name, and for another one than a sibling has", () => {
    expect(formErrors(form({ name: "  " }), subject())).toEqual({ name: "channelNameRequired" });
    expect(formErrors(form({ name: "Lobby" }), subject())).toEqual({ name: "channelNameTaken" });
    expect(formErrors(form({ name: "lobby" }), subject())).toEqual({});
  });

  it("takes a spacer without text, but no repeat spacer without a pattern", () => {
    expect(formErrors(form({ kind: "spacer", align: "left", spacerText: "" }), subject())).toEqual({});
    expect(formErrors(form({ kind: "spacer", align: "repeat", spacerText: "" }), subject())).toEqual({ name: "spacerPatternRequired" });
  });

  it("asks for a password only where none is set yet", () => {
    expect(formErrors(form({ name: "Raid", passwordOn: true }), subject())).toEqual({ password: "channelPasswordRequired" });
    const locked = editing({ hasPassword: true });
    expect(formErrors(initialForm(locked, ADMIN), locked)).toEqual({});
  });

  it("wants whole numbers from 0, the limit only while it is on", () => {
    const broken = { name: "Raid", maxClients: "", neededTalkPower: -1, neededJoinPower: 1.5 };
    expect(formErrors(form(broken), subject())).toEqual({
      neededTalkPower: "channelNumberInvalid",
      neededJoinPower: "channelNumberInvalid",
    });
    expect(formErrors(form({ ...broken, limited: true }), subject())).toHaveProperty("maxClients", "channelNumberInvalid");
  });

  it("checks nothing but the name of a rename", () => {
    const renaming = subject({ mode: "rename", name: "Games" });
    expect(formErrors(form({ name: "Raid", neededTalkPower: -1, passwordOn: true }, renaming), renaming)).toEqual({});
  });
});

describe("formSettings", () => {
  it("creates with the name and the lifetime, and nothing that was left as it came", () => {
    expect(settingsAfter(subject(), { name: "Raid" })).toEqual({ name: "Raid", channelType: "permanent" });
  });

  it("creates with everything that was set", () => {
    const change = { name: "Raid", type: "semiPermanent", codec: 5, codecQuality: 9, passwordOn: true, password: "pw" } as const;
    expect(settingsAfter(subject(), { ...change, limited: true, maxClients: 6, neededTalkPower: 20 })).toEqual({
      name: "Raid",
      channelType: "semiPermanent",
      codec: 5,
      codecQuality: 9,
      password: "pw",
      maxClients: 6,
      neededTalkPower: 20,
    });
  });

  it("sends nothing for an edit that changed nothing, and only what changed otherwise", () => {
    expect(settingsAfter(editing(), {})).toEqual({});
    expect(settingsAfter(editing(), { name: "Gaming", neededJoinPower: 50 })).toEqual({ name: "Gaming", neededJoinPower: 50 });
    expect(settingsAfter(editing(), { type: "semiPermanent", makeDefault: true })).toEqual({
      channelType: "semiPermanent",
      makeDefault: true,
    });
  });

  it("sets, keeps and removes a password", () => {
    const locked = editing({ hasPassword: true });
    expect(settingsAfter(locked, {})).toEqual({});
    expect(settingsAfter(locked, { password: "new" })).toEqual({ password: "new" });
    expect(settingsAfter(locked, { passwordOn: false, password: "ignored" })).toEqual({ password: "" });
    expect(settingsAfter(editing(), { passwordOn: true, password: "pw" })).toEqual({ password: "pw" });
  });

  it("sets, changes and lifts a limit", () => {
    expect(settingsAfter(editing(), { limited: true, maxClients: 0 })).toEqual({ maxClients: 0 });
    expect(settingsAfter(editing({ maxClients: 5 }), { maxClients: 8 })).toEqual({ maxClients: 8 });
    expect(settingsAfter(editing({ maxClients: 5 }), { limited: false })).toEqual({ maxClients: null });
    expect(settingsAfter(editing({ maxClients: 5 }), {})).toEqual({});
  });

  it("never takes the default away from the channel that has it", () => {
    expect(settingsAfter(editing({ isDefault: true }), { makeDefault: false })).toEqual({});
  });

  it("turns a channel into a spacer and back by its name alone", () => {
    expect(settingsAfter(editing(), { kind: "spacer", align: "center", spacerText: "---" })).toEqual({ name: "[cspacer1]---" });
    expect(settingsAfter(editing({}, "[cspacer5]---"), { kind: "channel", name: "Games" })).toEqual({ name: "Games" });
  });

  it("renames with the name only, whatever else the form holds", () => {
    const renaming = subject({ mode: "rename", name: "Games" });
    expect(settingsAfter(renaming, { name: "Gaming", type: "temporary", neededTalkPower: 5 })).toEqual({ name: "Gaming" });
    expect(settingsAfter(renaming, {})).toEqual({});
  });
});

describe("typeChoices", () => {
  it("offers a new channel what the session may create", () => {
    expect(typeChoices(subject(), ADMIN)).toEqual(["permanent", "semiPermanent", "temporary"]);
    expect(typeChoices(subject(), GUEST)).toEqual(["temporary"]);
  });

  it("gives the short form's switch something to turn to: temporary first, nothing without a permanent to leave", () => {
    expect(briefType(["permanent", "semiPermanent", "temporary"])).toBe("temporary");
    expect(briefType(["permanent", "semiPermanent"])).toBe("semiPermanent");
    expect(briefType(["permanent"])).toBeUndefined();
    expect(briefType(["semiPermanent", "temporary"])).toBeUndefined();
  });

  it("never offers to turn an existing channel temporary, but keeps the lifetime it has", () => {
    expect(typeChoices(editing(), ADMIN)).toEqual(["permanent", "semiPermanent"]);
    expect(typeChoices(editing({ type: "temporary" }), ADMIN)).toEqual(["permanent", "semiPermanent", "temporary"]);
    expect(typeChoices(editing({ type: "temporary" }), GUEST)).toEqual(["temporary"]);
  });
});

describe("visibleControls", () => {
  it("shows an administrator everything, the join power only on a channel that exists", () => {
    const creating = visibleControls(subject(), ADMIN, "channel");
    expect(creating).toMatchObject({ name: true, kind: true, type: true, makeDefault: true, codec: true, quality: true });
    expect(creating).toMatchObject({ password: true, limit: true, talkPower: true, joinPower: false });
    expect(visibleControls(editing(), ADMIN, "channel").joinPower).toBe(true);
  });

  it("shows a guest what a guest may set on a new channel", () => {
    expect(visibleControls(subject(), GUEST, "channel")).toEqual({
      name: true,
      kind: true,
      type: false,
      makeDefault: false,
      codec: false,
      quality: true,
      password: true,
      limit: false,
      talkPower: false,
      joinPower: false,
      place: false,
    });
  });

  it("asks for the place of a new channel only, where the session may name one", () => {
    const placing = channelRights([{ name: "b_channel_create_with_sortorder", value: 1 }]);
    expect(visibleControls(subject(), placing, "channel").place).toBe(true);
    expect(visibleControls(subject(), placing, "spacer").place).toBe(true);
    expect(visibleControls(editing(), placing, "channel").place).toBe(false);
  });

  it("hides the join power the session may not read, and everything a guest may not change", () => {
    expect(visibleControls(editing({ neededJoinPower: null }), ADMIN, "channel").joinPower).toBe(false);
    expect(Object.values(visibleControls(editing({ neededJoinPower: null }), GUEST, "channel")).some(Boolean)).toBe(false);
  });

  it("offers a spacer at the top level only, and no audio or default for one", () => {
    expect(visibleControls(subject({ topLevel: false }), ADMIN, "channel").kind).toBe(false);
    expect(visibleControls(subject(), ADMIN, "spacer")).toMatchObject({ makeDefault: false, codec: false, quality: false, password: true });
  });

  it("cuts a rename down to the name", () => {
    const shown = visibleControls(subject({ mode: "rename", name: "Games" }), ADMIN, "channel");
    expect(
      Object.entries(shown)
        .filter(([, on]) => on)
        .map(([control]) => control),
    ).toEqual(["name", "kind"]);
  });
});
