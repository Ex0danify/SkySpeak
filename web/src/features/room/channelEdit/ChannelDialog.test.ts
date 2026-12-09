import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { Input } from "@/shared/ui/input";
import { ListSelect } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { Segmented } from "@/shared/ui/tabs";
import { LocalizedError, text } from "@/shared/i18n/localizedText";
import type { ChannelDetails } from "@/features/session";
import ChannelDialog from "@/features/room/channelEdit/ChannelDialog.vue";
import type { FormSubject } from "@/features/room/channelEdit/channelForm";
import { channelRights } from "@/features/room/channelEdit/channelRights";

const ADMIN = channelRights(
  [
    "b_channel_create_permanent",
    "b_channel_create_temporary",
    "b_channel_create_with_password",
    "b_channel_create_with_maxclients",
    "b_channel_create_with_needed_talk_power",
    "b_channel_create_with_default",
    "b_channel_create_modify_with_codec_opusvoice",
    "b_channel_create_modify_with_codec_opusmusic",
    "b_channel_modify_name",
    "b_channel_modify_password",
    "b_channel_modify_make_default",
    "b_channel_modify_make_permanent",
    "b_channel_modify_make_semi_permanent",
    "b_channel_modify_needed_talk_power",
  ]
    .map((name) => ({ name, value: 1 }))
    .concat({ name: "i_channel_create_modify_with_codec_maxquality", value: 10 }),
);

const DETAILS: ChannelDetails = {
  type: "permanent",
  isDefault: false,
  hasPassword: false,
  codec: 4,
  codecQuality: 5,
  maxClients: null,
  neededTalkPower: 0,
  neededJoinPower: 0,
};

const subject = (extra: Partial<FormSubject> = {}): FormSubject => ({
  mode: "create",
  name: "",
  details: null,
  siblingNames: new Set(["Lobby"]),
  topLevel: true,
  ...extra,
});

let wrapper: VueWrapper | undefined;
afterEach(() => wrapper?.unmount());

// Opened after mounting, as the room does it, so the form starts from the subject of that opening.
async function open(of: FormSubject = subject(), props: Record<string, unknown> = {}) {
  wrapper = mount(ChannelDialog, {
    props: { modelValue: false, subject: of, title: "Channel", rights: ADMIN, loading: false, submitting: false, error: null, ...props },
    attachTo: document.body,
  });
  await wrapper.setProps({ modelValue: true });
  await nextTick();
  return wrapper;
}

const moreOptions = () => [...document.body.querySelectorAll("button")].find((button) => button.textContent?.trim() === "More options");

/** A new channel opens on the short form, this goes on to the whole one. */
async function openFull(of: FormSubject = subject(), props: Record<string, unknown> = {}) {
  const view = await open(of, props);
  moreOptions()!.click();
  await nextTick();
  await nextTick();
  return view;
}

const GUEST = channelRights([
  { name: "b_channel_create_temporary", value: 1 },
  { name: "b_channel_create_with_password", value: 1 },
]);
const PLACING = channelRights(
  ["b_channel_create_permanent", "b_channel_create_semi_permanent", "b_channel_create_with_sortorder"].map((name) => ({ name, value: 1 })),
);

async function submit() {
  document.getElementById("channel-form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await nextTick();
  await nextTick();
}

const submitted = (view: VueWrapper) => (view.emitted("submit") ?? []).map(([settings]) => settings);
const places = (view: VueWrapper) => (view.emitted("submit") ?? []).map(([, atTop]) => atTop);
// The label of a switch carries its hint too, the name is the first line.
const labels = () =>
  [...document.body.querySelectorAll("label")].map((label) => (label.querySelector(":scope > span.block") ?? label).textContent?.trim());
const input = (view: VueWrapper, label: string) =>
  view
    .findAllComponents(Input)
    .find((candidate) => document.querySelector(`label[for="${candidate.find("input").attributes("id")}"]`)?.textContent === label)!;
const toggle = (view: VueWrapper, id: string) => view.findAllComponents(Switch).find((candidate) => candidate.props("id") === id)!;

async function set(component: VueWrapper, value: unknown) {
  (component.vm as unknown as { $emit: (event: string, value: unknown) => void }).$emit("update:modelValue", value);
  await nextTick();
}

describe("ChannelDialog", () => {
  it("creates a channel with the name and the lifetime it opened on", async () => {
    const view = await open();
    await set(input(view, "Name"), "  Raid ");
    await submit();
    expect(submitted(view)).toEqual([{ name: "Raid", channelType: "permanent" }]);
  });

  it("holds back an empty or taken name, says why and puts the focus there", async () => {
    const view = await open();
    expect(document.body.textContent).not.toContain("Enter a name");
    await submit();
    expect(document.body.textContent).toContain("Enter a name");
    expect(document.activeElement).toBe(input(view, "Name").find("input").element);
    await set(input(view, "Name"), "Lobby");
    await submit();
    expect(document.body.textContent).toContain("A channel with this name already exists here");
    expect(submitted(view)).toEqual([]);
  });

  it("opens a new channel on a short form: name, password, whether it stays", async () => {
    const view = await open();
    expect(labels()).toEqual(["Name", "Password", "Permanent"]);
    expect(view.findComponent(Segmented).exists()).toBe(false);
    expect(document.body.textContent).toContain("Stays until someone deletes it");
    await set(input(view, "Name"), "Raid");
    await set(input(view, "Password"), "pw");
    await set(toggle(view, "channel-permanent"), false);
    expect(document.body.textContent).toContain("Deleted when the last person leaves");
    await submit();
    expect(submitted(view)).toEqual([{ name: "Raid", channelType: "temporary", password: "pw" }]);
    expect(places(view)).toEqual([false]);
  });

  it("asks top or bottom where the session may name the place, and bottom is the start", async () => {
    const view = await open(subject(), { rights: PLACING });
    // No password to set, and the switch stands for semi-permanent where temporary is not to be had.
    expect(labels()).toEqual(["Name", "Permanent"]);
    await set(input(view, "Name"), "Raid");
    await set(toggle(view, "channel-permanent"), false);
    expect(document.body.textContent).toContain("Stays until the server restarts");
    await set(view.findComponent(Segmented), "top");
    await submit();
    expect(submitted(view)).toEqual([{ name: "Raid", channelType: "semiPermanent" }]);
    expect(places(view)).toEqual([true]);
  });

  it("has no switch for a guest, and says what becomes of the channel", async () => {
    const view = await open(subject(), { rights: GUEST });
    expect(labels()).toEqual(["Name", "Password"]);
    expect(toggle(view, "channel-permanent")).toBeUndefined();
    expect(document.body.textContent).toContain("Deleted when the last person leaves. You are moved into it");
    await set(input(view, "Name"), "Mine");
    await submit();
    expect(submitted(view)).toEqual([{ name: "Mine", channelType: "temporary" }]);
  });

  it("goes on to every option with what was entered, the focus on the name, and never for an existing channel", async () => {
    const view = await open(subject(), { rights: { ...ADMIN, createWith: { ...ADMIN.createWith, order: true } } });
    await set(input(view, "Name"), "Raid");
    await set(input(view, "Password"), "pw");
    await set(toggle(view, "channel-permanent"), false);
    await set(view.findComponent(Segmented), "top");
    moreOptions()!.click();
    await nextTick();
    await nextTick();

    expect(moreOptions()).toBeUndefined();
    expect(labels()).toEqual(expect.arrayContaining(["Lifetime", "Codec", "Default channel", "Limit members"]));
    expect(input(view, "Name").props("modelValue")).toBe("Raid");
    expect(document.activeElement).toBe(input(view, "Name").find("input").element);
    expect(toggle(view, "channel-password-on").props("modelValue")).toBe(true);
    expect(input(view, "Channel password").props("modelValue")).toBe("pw");
    await submit();
    expect(submitted(view)).toEqual([{ name: "Raid", channelType: "temporary", password: "pw" }]);
    expect(places(view)).toEqual([true]);

    wrapper!.unmount();
    await open(subject({ mode: "edit", name: "Talk", details: DETAILS }));
    expect(moreOptions()).toBeUndefined();
    expect(labels()).toContain("Lifetime");
  });

  it("builds a spacer from alignment and text, with a preview that screen readers skip", async () => {
    const view = await openFull();
    await set(view.findComponent(Segmented), "spacer");
    expect(labels()).toEqual(expect.arrayContaining(["Alignment", "Text"]));
    expect(labels()).not.toContain("Codec");
    await set(view.findAllComponents(ListSelect)[0]!, "repeat");
    expect(labels()).toContain("Pattern");
    await set(input(view, "Pattern"), "=");
    const preview = document.body.querySelector("[data-spacer-fill]")!;
    expect(preview.textContent).toContain("===");
    expect(preview.closest("[aria-hidden='true']")).not.toBeNull();
    await submit();
    expect(submitted(view)).toEqual([{ name: "[*spacer0]=", channelType: "permanent" }]);
  });

  it("offers no spacer below another channel", async () => {
    const view = await openFull(subject({ topLevel: false }));
    expect(view.findComponent(Segmented).exists()).toBe(false);
  });

  it("opens the password and the limit behind their switches", async () => {
    const view = await openFull();
    expect(labels()).not.toContain("Channel password");
    await set(input(view, "Name"), "Raid");
    await set(toggle(view, "channel-password-on"), true);
    await set(toggle(view, "channel-limit-on"), true);
    await submit();
    expect(document.body.textContent).toContain("Enter a password");
    await set(input(view, "Channel password"), "pw");
    await set(input(view, "Most members at once"), 4);
    await submit();
    expect(submitted(view)).toEqual([{ name: "Raid", channelType: "permanent", password: "pw", maxClients: 4 }]);
  });

  it("locks the default to a permanent channel without a password, and those two while it is on", async () => {
    const view = await openFull();
    const makeDefault = () => toggle(view, "channel-default");
    expect(makeDefault().props("disabled")).toBe(false);
    await set(toggle(view, "channel-password-on"), true);
    expect(makeDefault().props("disabled")).toBe(true);
    await set(toggle(view, "channel-password-on"), false);
    await set(makeDefault(), true);
    expect(toggle(view, "channel-password-on").props("disabled")).toBe(true);
    // The select is generic, which hides its props from the wrapper's types.
    const itemsOf = (select: VueWrapper) => (select.props() as { items: { value: string }[] }).items;
    const lifetimes = view.findAllComponents(ListSelect).find((select) => itemsOf(select)[0]?.value === "permanent")!;
    expect(itemsOf(lifetimes)).toEqual([
      { value: "permanent", label: "Permanent", disabled: false },
      { value: "temporary", label: "Temporary", disabled: true },
    ]);
  });

  it("waits for the settings of a channel, then sends only what was changed", async () => {
    const editing = subject({ mode: "edit", name: "Games", details: null });
    const view = await open(editing, { loading: true });
    expect(document.getElementById("channel-form")).toBeNull();
    expect(document.body.textContent).toContain("Loading the channel settings");
    await view.setProps({ loading: false, subject: { ...editing, details: { ...DETAILS, isDefault: true, neededTalkPower: 20 } } });
    await nextTick();
    expect(input(view, "Name").props("modelValue")).toBe("Games");
    // The channel that is the default keeps it, the switch is there to show it.
    expect(toggle(view, "channel-default").props("disabled")).toBe(true);
    expect(document.body.textContent).toContain("This is the default channel");
    await set(input(view, "Needed talk power"), 35);
    await set(input(view, "Needed join power"), 50);
    await submit();
    expect(submitted(view)).toEqual([{ neededTalkPower: 35, neededJoinPower: 50 }]);
  });

  it("shows a rename as the name alone", async () => {
    const view = await open(subject({ mode: "rename", name: "[cspacer3]Games" }));
    expect(labels()).toEqual(["Alignment", "Text"]);
    await set(input(view, "Text"), "Gaming");
    await submit();
    expect(submitted(view)).toEqual([{ name: "[cspacer3]Gaming" }]);
  });

  it("puts a refused name under the name, and any other refusal above the form with the permission it lacked", async () => {
    const view = await open(subject({ mode: "rename", name: "Games" }));
    await view.setProps({ error: new LocalizedError(text("err_CHANNEL_NAME_IN_USE"), "CHANNEL_NAME_IN_USE") });
    expect(document.body.querySelector("[role='alert']")).toBeNull();
    expect(input(view, "Name").find("input").attributes("aria-invalid")).toBe("true");
    expect(document.body.textContent).toContain("A channel with this name already exists there");
    const denied = new LocalizedError(text("err_PERMISSION_DENIED", { permission: "b_channel_modify_name" }), "PERMISSION_DENIED");
    await view.setProps({ error: denied });
    const alert = document.body.querySelector("[role='alert']")!;
    expect(alert.textContent).toContain("The channel could not be saved");
    expect(alert.textContent).toContain("You do not have permission to perform this action");
    expect(alert.textContent).toContain("b_channel_modify_name");
  });

  it("starts over on the next opening", async () => {
    const view = await open();
    await set(input(view, "Name"), "Raid");
    await view.setProps({ modelValue: false });
    await view.setProps({ modelValue: true });
    await nextTick();
    expect(input(view, "Name").props("modelValue")).toBe("");
  });
});
