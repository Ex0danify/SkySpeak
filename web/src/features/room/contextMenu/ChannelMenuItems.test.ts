import { mount, type VueWrapper } from "@vue/test-utils";
import { computed, defineComponent, h, nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Menu } from "@/shared/ui/menu";
import { provideChannelEdit, type ChannelEditApi, type ChannelEditRights } from "@/features/room/channelEditApi";
import { provideContextActions, type ContextMenuActions } from "@/features/room/contextMenuApi";
import ChannelMenuItems from "@/features/room/contextMenu/ChannelMenuItems.vue";
import type { TreeChannel } from "@/features/room/roomTypes";

const talk = {
  id: "2",
  parentID: "0",
  order: "0",
  name: "Talk",
  description: "",
  depth: 0,
  members: [],
  rootId: "2",
  isLastChild: true,
  ancestorLines: [],
} as TreeChannel;
const spacer = { ...talk, id: "5", name: "[cspacer0]Games", spacer: { align: "center", text: "Games" } } as TreeChannel;

const actions = { currentChannelId: ref("1"), switchChannel: vi.fn(), copyChannelName: vi.fn() } as unknown as ContextMenuActions;
const NONE: ChannelEditRights = { create: false, createChild: false, edit: false, rename: false, move: false, delete: false };
const ALL: ChannelEditRights = { create: true, createChild: true, edit: true, rename: true, move: true, delete: true };

const rights = ref<ChannelEditRights>(NONE);
const edit: ChannelEditApi = {
  can: computed(() => rights.value),
  addChannel: vi.fn(),
  editChannel: vi.fn(),
  renameChannel: vi.fn(),
  moveChannel: vi.fn(),
  canDropChannel: vi.fn(),
  dropChannel: vi.fn(),
  deleteChannel: vi.fn(),
};

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  rights.value = NONE;
  vi.clearAllMocks();
  // The phone sheet renders its items in place, where a test can click them.
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  wrapper?.unmount();
  vi.unstubAllGlobals();
});

async function openMenu(channel: TreeChannel, withEditor = true) {
  const Host = defineComponent({
    setup() {
      provideContextActions(actions);
      if (withEditor) provideChannelEdit(edit);
      return () => h(Menu, { open: true, label: channel.name }, () => h(ChannelMenuItems, { channel }));
    },
  });
  wrapper = mount(Host, { attachTo: document.body });
  await nextTick();
  await nextTick();
}

const entries = () => [...document.body.querySelectorAll<HTMLButtonElement>("button")].map((button) => button.textContent?.trim());
const entry = (name: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === name)!;

describe("ChannelMenuItems", () => {
  it("offers no editing without the rights, nor outside a room", async () => {
    await openMenu(talk);
    expect(entries()).toEqual(expect.arrayContaining(["Switch channel", "Copy channel name"]));
    expect(entries()).not.toEqual(expect.arrayContaining(["Edit channel"]));
    expect(document.body.querySelector("[role='separator']")).toBeNull();
    wrapper!.unmount();
    rights.value = ALL;
    await openMenu(talk, false);
    for (const name of ["Edit channel", "Rename", "Move", "Add subchannel", "Delete channel"]) {
      expect(entries(), name).not.toContain(name);
    }
  });

  it("offers each entry by its own right and hands the channel to the editor", async () => {
    rights.value = ALL;
    await openMenu(talk);
    entry("Edit channel").click();
    entry("Rename").click();
    entry("Move").click();
    entry("Add subchannel").click();
    entry("Delete channel").click();
    expect(edit.editChannel).toHaveBeenCalledWith(talk);
    expect(edit.renameChannel).toHaveBeenCalledWith(talk);
    expect(edit.moveChannel).toHaveBeenCalledWith(talk);
    expect(edit.addChannel).toHaveBeenCalledWith(talk);
    expect(edit.deleteChannel).toHaveBeenCalledWith(talk);
    wrapper!.unmount();
    rights.value = { ...NONE, rename: true };
    await openMenu(talk);
    expect(entries()).toEqual(expect.arrayContaining(["Rename"]));
    expect(entries()).not.toEqual(expect.arrayContaining(["Edit channel"]));
    expect(entries()).not.toEqual(expect.arrayContaining(["Add subchannel"]));
    wrapper!.unmount();
    rights.value = { ...NONE, move: true };
    await openMenu(talk);
    expect(entries()).toContain("Move");
    expect(entries()).not.toContain("Rename");
  });

  it("offers deleting last, and never for the default channel", async () => {
    rights.value = { ...NONE, delete: true };
    await openMenu(talk);
    expect(
      entries()
        .filter((name) => name !== "Close")
        .at(-1),
    ).toBe("Delete channel");
    wrapper!.unmount();
    await openMenu({ ...talk, isDefault: true });
    expect(entries()).not.toContain("Delete channel");
  });

  it("lets nobody join or fill a spacer, but edit, rename and move it", async () => {
    rights.value = ALL;
    await openMenu(spacer);
    expect(entries()).toEqual(expect.arrayContaining(["Copy channel name", "Edit channel", "Rename", "Move"]));
    expect(entries()).not.toEqual(expect.arrayContaining(["Switch channel"]));
    expect(entries()).not.toEqual(expect.arrayContaining(["Add subchannel"]));
  });
});
