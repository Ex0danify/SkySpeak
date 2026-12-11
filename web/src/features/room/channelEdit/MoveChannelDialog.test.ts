import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { ListSelect } from "@/shared/ui/select";
import type { TreeChannel } from "@/features/room/roomTypes";
import MoveChannelDialog from "@/features/room/channelEdit/MoveChannelDialog.vue";

const row = (id: string, parentID: string, name: string, depth = 0, extra: Partial<TreeChannel> = {}): TreeChannel => ({
  id,
  parentID,
  order: "0",
  description: "",
  name,
  depth,
  members: [],
  rootId: id,
  isLastChild: false,
  ancestorLines: [],
  ...extra,
});

const TREE = [
  row("1", "0", "Lobby"),
  row("2", "0", "Talk"),
  row("3", "2", "Raid", 1),
  row("4", "2", "Chill", 1),
  row("5", "0", "[cspacer0]Games", 0, { spacer: { align: "center", text: "Games" } }),
];
const at = (id: string) => TREE.find((channel) => channel.id === id)!;

let wrapper: VueWrapper | undefined;
afterEach(() => wrapper?.unmount());

async function open(channel: TreeChannel) {
  wrapper = mount(MoveChannelDialog, { props: { modelValue: false, channel, tree: TREE, submitting: false }, attachTo: document.body });
  await wrapper.setProps({ modelValue: true });
  await nextTick();
  return wrapper;
}

type Item = { value: string; label: string; depth?: number };
const selects = (view: VueWrapper) => view.findAllComponents(ListSelect);
const itemsOf = (select: VueWrapper) => (select.props() as { items: Item[] }).items;
const valueOf = (select: VueWrapper) => (select.props() as { modelValue: string }).modelValue;

async function choose(select: VueWrapper, value: string) {
  (select.vm as unknown as { $emit: (event: string, value: string) => void }).$emit("update:modelValue", value);
  await nextTick();
}

async function submit() {
  document.getElementById("channel-move-form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await nextTick();
}

describe("MoveChannelDialog", () => {
  it("opens on the place the channel has and says that people stay inside", async () => {
    const view = await open(at("4"));
    expect(document.body.textContent).toContain("Move Chill");
    expect(document.body.textContent).toContain("People inside stay in the channel");
    const [parent, position] = selects(view);
    expect(valueOf(parent!)).toBe("2");
    expect(valueOf(position!)).toBe("3");
    await submit();
    expect(view.emitted("move")).toEqual([[{ parentId: "2", order: "3" }]]);
  });

  it("offers the top level and every channel but itself, its subtree and the spacers, indented by depth", async () => {
    const view = await open(at("2"));
    expect(itemsOf(selects(view)[0]!)).toEqual([
      { value: "0", label: "Top level", depth: 0 },
      { value: "1", label: "Lobby", depth: 1 },
    ]);
    wrapper!.unmount();
    expect(itemsOf(selects(await open(at("3")))[0]!).map((item) => [item.label, item.depth])).toEqual([
      ["Top level", 0],
      ["Lobby", 1],
      ["Talk", 1],
      ["Chill", 2],
    ]);
  });

  it("lists the places among the siblings of the chosen parent, a spacer by what it shows", async () => {
    const view = await open(at("4"));
    expect(itemsOf(selects(view)[1]!)).toEqual([
      { value: "0", label: "First" },
      { value: "3", label: "After Raid" },
    ]);
    await choose(selects(view)[0]!, "0");
    expect(itemsOf(selects(view)[1]!).map((item) => item.label)).toEqual(["First", "After Lobby", "After Talk", "After Games"]);
  });

  it("starts at the end of another parent, and back at the own place in the own one", async () => {
    const view = await open(at("3"));
    const [parent, position] = selects(view);
    await choose(parent!, "0");
    expect(valueOf(position!)).toBe("5");
    await choose(parent!, "1");
    expect(valueOf(position!)).toBe("0");
    await choose(parent!, "2");
    expect(valueOf(position!)).toBe("0");
    await choose(position!, "4");
    await submit();
    expect(view.emitted("move")).toEqual([[{ parentId: "2", order: "4" }]]);
  });

  it("lets a spacer change its place only, since it stays at the top level", async () => {
    const view = await open(at("5"));
    expect(document.body.textContent).toContain("Move Games");
    expect(selects(view)).toHaveLength(1);
    await choose(selects(view)[0]!, "0");
    await submit();
    expect(view.emitted("move")).toEqual([[{ parentId: "0", order: "0" }]]);
  });
});
