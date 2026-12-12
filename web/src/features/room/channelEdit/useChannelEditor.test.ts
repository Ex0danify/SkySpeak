import { createPinia, setActivePinia } from "pinia";
import { ref } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDialogQueue } from "@/shared/composables/useDialog";
import { useToast } from "@/shared/composables/useToast";
import { LocalizedError, text } from "@/shared/i18n/localizedText";
import { useSessionStore, type ChannelDetails } from "@/features/session";
import type { TreeChannel } from "@/features/room/roomTypes";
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

const row = (id: string, parentID: string, name: string, extra: Partial<TreeChannel> = {}): TreeChannel => ({
  id,
  parentID,
  order: "0",
  description: "",
  name,
  depth: parentID === "0" ? 0 : 1,
  members: [],
  rootId: parentID === "0" ? id : parentID,
  isLastChild: false,
  ancestorLines: [],
  ...extra,
});

// In the order shown: Lobby, Talk with Raid and Chill below it, then a spacer.
const CHANNELS: TreeChannel[] = [
  row("1", "0", "Lobby"),
  row("2", "0", "Talk"),
  row("3", "2", "Raid"),
  row("4", "2", "Chill"),
  row("5", "0", "[cspacer0]Games", { spacer: { align: "center", text: "Games" } }),
];

const refusal = new LocalizedError(text("err_CHANNEL_NAME_IN_USE"), "CHANNEL_NAME_IN_USE");

function setup(overrides: Partial<Parameters<typeof useChannelEditor>[0]["actions"]> = {}, tree = CHANNELS) {
  const actions = {
    createChannel: vi.fn(async () => undefined),
    editChannel: vi.fn(async () => undefined),
    moveChannel: vi.fn(async () => undefined),
    deleteChannel: vi.fn(async () => undefined),
    getChannelDetails: vi.fn(async () => DETAILS),
    ...overrides,
  };
  return { actions, editor: useChannelEditor({ actions, tree: ref(tree) }) };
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
    const none = { create: false, createChild: false, edit: false, rename: false, move: false, delete: false };
    expect(editor.api.can.value).toEqual(none);
    grant("b_channel_create_temporary");
    expect(editor.api.can.value).toEqual({ ...none, create: true });
    grant("b_channel_create_child", "b_channel_modify_name");
    // A subchannel needs a lifetime the session may create too.
    expect(editor.api.can.value).toEqual({ ...none, edit: true, rename: true });
    grant("b_channel_create_permanent", "b_channel_create_child", "b_channel_modify_password");
    expect(editor.api.can.value).toEqual({ ...none, create: true, createChild: true, edit: true });
    // Reordering is no editing, it has the move dialog.
    grant("b_channel_modify_sortorder");
    expect(editor.api.can.value).toEqual({ ...none, move: true });
    grant("b_channel_delete_temporary");
    expect(editor.api.can.value).toEqual({ ...none, delete: true });
  });
});

describe("adding a channel", () => {
  it("opens on the top level with the names that are taken there", () => {
    const { editor } = setup();
    editor.api.addChannel();
    expect(editor.dialog.open).toBe(true);
    expect(editor.title.value).toBe("Add a channel");
    expect(editor.subject.value).toMatchObject({ mode: "create", name: "", details: null, topLevel: true });
    expect([...editor.subject.value.siblingNames]).toEqual(["Lobby", "Talk", "[cspacer0]Games"]);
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

  it("never creates with a join power, which the gateway refuses for a channel that does not exist yet", async () => {
    const { actions, editor } = setup();
    editor.api.addChannel(channel("2") as never);
    await editor.submit({ name: "Late", channelType: "temporary", neededJoinPower: 50 });
    expect(actions.createChannel).toHaveBeenCalledWith({ name: "Late", channelType: "temporary" }, { parentId: "2" });
  });

  it("names no place for a channel that goes last, which is where the server puts it", async () => {
    grant("b_channel_create_permanent", "b_channel_create_with_sortorder");
    const { actions, editor } = setup();
    editor.api.addChannel();
    await editor.submit({ name: "[*spacer0]=", channelType: "permanent" });
    expect(actions.createChannel).toHaveBeenCalledWith({ name: "[*spacer0]=", channelType: "permanent" }, {});
    // A spacer is named by what it shows.
    expect(lastToast()).toMatchObject({ description: "=" });
    editor.api.addChannel(channel("2") as never);
    await editor.submit({ name: "Late", channelType: "permanent" });
    expect(actions.createChannel).toHaveBeenLastCalledWith({ name: "Late", channelType: "permanent" }, { parentId: "2" });
  });

  it("asks for the first place when the channel is to go ahead of its siblings, where it may name one", async () => {
    grant("b_channel_create_permanent", "b_channel_create_with_sortorder");
    const { actions, editor } = setup();
    editor.api.addChannel();
    await editor.submit({ name: "First", channelType: "permanent" }, true);
    expect(actions.createChannel).toHaveBeenCalledWith({ name: "First", channelType: "permanent" }, { order: "0" });
    editor.api.addChannel(channel("2") as never);
    await editor.submit({ name: "First", channelType: "permanent" }, true);
    expect(actions.createChannel).toHaveBeenLastCalledWith({ name: "First", channelType: "permanent" }, { parentId: "2", order: "0" });
    grant("b_channel_create_permanent");
    editor.api.addChannel();
    await editor.submit({ name: "First", channelType: "permanent" }, true);
    expect(actions.createChannel).toHaveBeenLastCalledWith({ name: "First", channelType: "permanent" }, {});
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

describe("moving a channel", () => {
  it("opens the dialog for the channel and moves it to the place chosen there", async () => {
    const { actions, editor } = setup();
    editor.api.moveChannel(channel("4"));
    expect(editor.moveDialog.open).toBe(true);
    expect(editor.moving.value?.id).toBe("4");
    await editor.confirmMove({ parentId: "0", order: "1" });
    expect(actions.moveChannel).toHaveBeenCalledWith("4", "0", "1");
    expect(editor.moveDialog.open).toBe(false);
    expect(lastToast()).toMatchObject({ title: "Channel moved", description: "Chill", variant: "success" });
  });

  it("closes without a command when the place is the one it has", async () => {
    const { actions, editor } = setup();
    editor.api.moveChannel(channel("4"));
    await editor.confirmMove({ parentId: "2", order: "3" });
    expect(actions.moveChannel).not.toHaveBeenCalled();
    expect(editor.moveDialog.open).toBe(false);
    expect(useToast().toasts.value).toEqual([]);
  });

  it("says why a move was refused and keeps the dialog for another place", async () => {
    const { editor } = setup({ moveChannel: vi.fn().mockRejectedValue(refusal) });
    editor.api.moveChannel(channel("4"));
    await editor.confirmMove({ parentId: "0", order: "0" });
    expect(editor.moveDialog).toMatchObject({ open: true, submitting: false });
    expect(lastToast()).toMatchObject({ title: "The channel could not be moved", variant: "danger" });
  });

  it("moves a dropped channel to where the drop points, and tells a drop that is no move apart", async () => {
    const { actions, editor } = setup();
    expect(editor.api.canDropChannel(channel("1"), channel("2"), "into")).toBe(true);
    expect(editor.api.canDropChannel(channel("2"), channel("3"), "into")).toBe(false);
    expect(editor.api.canDropChannel(channel("5"), channel("2"), "into")).toBe(false);
    await editor.api.dropChannel(channel("2"), channel("3"), "into");
    expect(actions.moveChannel).not.toHaveBeenCalled();
    await editor.api.dropChannel(channel("1"), channel("2"), "into");
    expect(actions.moveChannel).toHaveBeenCalledWith("1", "2", "4");
    await editor.api.dropChannel(channel("5"), channel("1"), "before");
    expect(actions.moveChannel).toHaveBeenLastCalledWith("5", "0", "0");
    expect(lastToast()).toMatchObject({ title: "Channel moved", description: "Games" });
  });
});

describe("deleting a channel", () => {
  const { current, settle } = useDialogQueue();
  const people = (count: number) => Array.from({ length: count }, (_, id) => ({ id, nickname: `p${id}` })) as TreeChannel["members"];
  const message = () => (current.value?.kind === "confirm" ? current.value.options.message : undefined);
  const answer = async (confirmed: boolean) => {
    settle(current.value!.id, confirmed);
    await Promise.resolve();
  };

  it("asks first, as a destructive step that cannot be undone, and deletes on a yes", async () => {
    const { actions, editor } = setup();
    const done = editor.api.deleteChannel(channel("1"));
    expect(current.value).toMatchObject({
      kind: "confirm",
      options: {
        title: "Delete Lobby?",
        message: "This cannot be undone.",
        variant: "danger",
        confirmLabel: "Delete channel",
        cancelLabel: "Cancel",
      },
    });
    expect(actions.deleteChannel).not.toHaveBeenCalled();
    await answer(true);
    await done;
    expect(actions.deleteChannel).toHaveBeenCalledWith("1");
    expect(lastToast()).toMatchObject({ title: "Channel deleted", description: "Lobby", variant: "success" });
  });

  it("deletes nothing on a no", async () => {
    const { actions, editor } = setup();
    const done = editor.api.deleteChannel(channel("5"));
    expect(current.value?.options.title).toBe("Delete Games?");
    await answer(false);
    await done;
    expect(actions.deleteChannel).not.toHaveBeenCalled();
    expect(useToast().toasts.value).toEqual([]);
  });

  it("says how many subchannels go with it and how many people get moved", async () => {
    const tree = [
      row("1", "0", "Lobby", { members: people(3) }),
      row("2", "0", "Talk", { members: people(1) }),
      row("3", "2", "Raid"),
      row("4", "2", "Chill", { members: people(2) }),
      row("6", "0", "Solo", { members: people(1) }),
      row("7", "6", "Below"),
    ];
    const { editor } = setup({}, tree);
    const done = editor.api.deleteChannel(tree[1]!);
    expect(message()).toBe(
      "This cannot be undone. Its 2 subchannels are deleted with it. The 3 people inside are moved to the default channel.",
    );
    await answer(false);
    await done;
    const other = editor.api.deleteChannel(tree[4]!);
    expect(message()).toBe("This cannot be undone. Its subchannel is deleted with it. The person inside is moved to the default channel.");
    await answer(false);
    await other;
  });

  it("says why the server refused", async () => {
    const { editor } = setup({ deleteChannel: vi.fn().mockRejectedValue(refusal) });
    const done = editor.api.deleteChannel(channel("1"));
    await answer(true);
    await done;
    expect(lastToast()).toMatchObject({ title: "The channel could not be deleted", variant: "danger" });
  });
});
