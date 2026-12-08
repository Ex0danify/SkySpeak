import { createPinia, setActivePinia } from "pinia";
import { reactive } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToast } from "@/shared/composables/useToast";
import { LocalizedError, text } from "@/shared/i18n/localizedText";
import { useSessionStore, type ChannelDetails, type ChannelInfo } from "@/features/session";
import { useChannelEditor } from "@/features/room/channelEdit/useChannelEditor";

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

const CHANNELS: ChannelInfo[] = [
  { id: "1", parentID: "0", order: "0", name: "Lobby" },
  { id: "5", parentID: "0", order: "2", name: "[cspacer0]Games" },
  { id: "2", parentID: "0", order: "1", name: "Talk" },
  { id: "3", parentID: "2", order: "0", name: "Raid" },
  { id: "4", parentID: "2", order: "3", name: "Chill" },
];

const refusal = new LocalizedError(text("err_CHANNEL_NAME_IN_USE"), "CHANNEL_NAME_IN_USE");

function setup(overrides: Partial<Parameters<typeof useChannelEditor>[0]["actions"]> = {}) {
  const actions = {
    createChannel: vi.fn(async () => undefined),
    editChannel: vi.fn(async () => undefined),
    getChannelDetails: vi.fn(async () => DETAILS),
    ...overrides,
  };
  const roster = reactive({ channels: CHANNELS.map((channel) => ({ ...channel })) });
  return { actions, roster, editor: useChannelEditor({ actions, roster }) };
}

const grant = (...names: string[]) => {
  useSessionStore().permissions = names.map((name) => ({ name, value: 1 }));
};
const lastToast = () => useToast().toasts.value.at(-1);
const channel = (id: string) => CHANNELS.find((candidate) => candidate.id === id)!;

beforeEach(() => {
  setActivePinia(createPinia());
  useToast().dismiss();
});

describe("what is offered", () => {
  it("is nothing without a right, and each entry with its own", () => {
    const { editor } = setup();
    expect(editor.api.can.value).toEqual({ create: false, createChild: false, edit: false, rename: false });
    grant("b_channel_create_temporary");
    expect(editor.api.can.value).toEqual({ create: true, createChild: false, edit: false, rename: false });
    grant("b_channel_create_child", "b_channel_modify_name");
    // A subchannel needs a lifetime the session may create too.
    expect(editor.api.can.value).toEqual({ create: false, createChild: false, edit: true, rename: true });
    grant("b_channel_create_permanent", "b_channel_create_child", "b_channel_modify_password");
    expect(editor.api.can.value).toEqual({ create: true, createChild: true, edit: true, rename: false });
  });
});

describe("adding a channel", () => {
  it("opens on the top level with the names that are taken there", () => {
    const { editor } = setup();
    editor.api.addChannel();
    expect(editor.dialog.open).toBe(true);
    expect(editor.title.value).toBe("Add a channel");
    expect(editor.subject.value).toMatchObject({ mode: "create", name: "", details: null, topLevel: true });
    expect([...editor.subject.value.siblingNames]).toEqual(["Lobby", "[cspacer0]Games", "Talk"]);
  });

  it("opens below a channel, where a spacer has no place", () => {
    const { editor } = setup();
    editor.api.addChannel(channel("2") as never);
    expect(editor.title.value).toBe("Add a subchannel to Talk");
    expect(editor.subject.value.topLevel).toBe(false);
    expect([...editor.subject.value.siblingNames]).toEqual(["Raid", "Chill"]);
  });

  it("creates first where the server lets us name no place, then closes and says so", async () => {
    const { actions, editor } = setup();
    editor.api.addChannel(channel("2") as never);
    await editor.submit({ name: "Late", channelType: "temporary" });
    expect(actions.createChannel).toHaveBeenCalledWith({ name: "Late", channelType: "temporary" }, { parentId: "2" });
    expect(editor.dialog.open).toBe(false);
    expect(lastToast()).toMatchObject({ title: "Channel created", description: "Late", variant: "success" });
  });

  it("creates below the last sibling where it may name the place", async () => {
    grant("b_channel_create_permanent", "b_channel_create_with_sortorder");
    const { actions, editor } = setup();
    editor.api.addChannel();
    await editor.submit({ name: "[*spacer0]=", channelType: "permanent" });
    expect(actions.createChannel).toHaveBeenCalledWith({ name: "[*spacer0]=", channelType: "permanent" }, { order: "5" });
    // A spacer is named by what it shows.
    expect(lastToast()).toMatchObject({ description: "=" });
    editor.api.addChannel(channel("2") as never);
    await editor.submit({ name: "Late", channelType: "permanent" });
    expect(actions.createChannel).toHaveBeenLastCalledWith({ name: "Late", channelType: "permanent" }, { parentId: "2", order: "4" });
  });

  it("stays open with the refusal for the form to show, and clears it on the next attempt", async () => {
    const createChannel = vi.fn().mockRejectedValueOnce(refusal).mockResolvedValueOnce(undefined);
    const { editor } = setup({ createChannel });
    editor.api.addChannel();
    await editor.submit({ name: "Lobby" });
    expect(editor.dialog).toMatchObject({ open: true, submitting: false, error: refusal });
    expect(useToast().toasts.value).toEqual([]);
    await editor.submit({ name: "Hall" });
    expect(editor.dialog).toMatchObject({ open: false, error: null });
  });
});

describe("editing a channel", () => {
  it("asks the server for the settings while the dialog waits", async () => {
    let arrive!: (details: ChannelDetails) => void;
    const getChannelDetails = vi.fn(() => new Promise<ChannelDetails>((resolve) => (arrive = resolve)));
    const { editor } = setup({ getChannelDetails });
    const opening = editor.api.editChannel(channel("3") as never);
    expect(editor.dialog).toMatchObject({ open: true, loading: true, details: null });
    expect(editor.title.value).toBe("Edit Raid");
    arrive({ ...DETAILS, neededTalkPower: 20 });
    await opening;
    expect(editor.dialog).toMatchObject({ loading: false, details: { neededTalkPower: 20 } });
    expect(editor.subject.value).toMatchObject({ mode: "edit", name: "Raid", topLevel: false });
    expect([...editor.subject.value.siblingNames]).toEqual(["Chill"]);
  });

  it("closes and says why when the settings do not come", async () => {
    const denied = new LocalizedError(text("err_PERMISSION_DENIED"), "PERMISSION_DENIED");
    const { editor } = setup({ getChannelDetails: vi.fn().mockRejectedValue(denied) });
    await editor.api.editChannel(channel("3") as never);
    expect(editor.dialog.open).toBe(false);
    expect(lastToast()).toMatchObject({ title: "The channel settings could not be loaded", variant: "danger" });
  });

  it("drops settings that arrive for a dialog that moved on", async () => {
    let arrive!: (details: ChannelDetails) => void;
    const getChannelDetails = vi.fn(() => new Promise<ChannelDetails>((resolve) => (arrive = resolve)));
    const { editor } = setup({ getChannelDetails });
    const opening = editor.api.editChannel(channel("3") as never);
    editor.api.renameChannel(channel("2") as never);
    arrive(DETAILS);
    await opening;
    expect(editor.dialog).toMatchObject({ mode: "rename", channelId: "2", details: null, loading: false });
  });

  it("sends what changed, and nothing at all for a save without a change", async () => {
    const { actions, editor } = setup();
    await editor.api.editChannel(channel("3") as never);
    await editor.submit({});
    expect(actions.editChannel).not.toHaveBeenCalled();
    expect(editor.dialog.open).toBe(false);
    expect(useToast().toasts.value).toEqual([]);
    await editor.api.editChannel(channel("3") as never);
    await editor.submit({ neededJoinPower: 50 });
    expect(actions.editChannel).toHaveBeenCalledWith("3", { neededJoinPower: 50 });
    expect(lastToast()).toMatchObject({ title: "Channel saved", description: "Raid" });
  });
});

describe("renaming a channel", () => {
  it("opens at once, without asking the server for anything", async () => {
    const { actions, editor } = setup();
    editor.api.renameChannel(channel("5") as never);
    expect(actions.getChannelDetails).not.toHaveBeenCalled();
    expect(editor.dialog).toMatchObject({ open: true, mode: "rename", loading: false });
    expect(editor.title.value).toBe("Rename Games");
    expect(editor.subject.value).toMatchObject({ name: "[cspacer0]Games", topLevel: true });
    await editor.submit({ name: "[cspacer0]Fun" });
    expect(actions.editChannel).toHaveBeenCalledWith("5", { name: "[cspacer0]Fun" });
    expect(lastToast()).toMatchObject({ title: "Channel saved", description: "Fun" });
  });
});
