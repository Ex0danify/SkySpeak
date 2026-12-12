import { mount, type VueWrapper } from "@vue/test-utils";
import { computed, defineComponent, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { provideChannelEdit, type ChannelEditApi } from "@/features/room/channelEditApi";
import type { TreeChannel } from "@/features/room/roomTypes";
import { useChannelDrag } from "@/features/room/members/useChannelDrag";

const row = (id: string, extra: Partial<TreeChannel> = {}): TreeChannel => ({
  id,
  parentID: "0",
  order: "0",
  description: "",
  name: `channel ${id}`,
  depth: 0,
  members: [],
  rootId: id,
  isLastChild: false,
  ancestorLines: [],
  ...extra,
});
const CHANNELS = [row("1"), row("2"), row("3", { spacer: { align: "center", text: "x" } })];

const movable = ref(true);
const edit = {
  can: computed(() => ({ create: false, createChild: false, edit: false, rename: false, move: movable.value })),
  canDropChannel: vi.fn(() => true),
  dropChannel: vi.fn(),
} as unknown as ChannelEditApi;

let wrapper: VueWrapper | undefined;
let drag!: ReturnType<typeof useChannelDrag>;

// Rows 40 px high, one below the other, the way the hit test finds them.
function mountRows(withEditor = true) {
  const Rows = defineComponent({
    setup() {
      drag = useChannelDrag(() => CHANNELS);
      return () =>
        h(
          "div",
          CHANNELS.map((channel) => h("button", { "data-channel-drop-id": channel.id, onClick: () => clicks.push(channel.id) })),
        );
    },
  });
  // The editor comes from above the tree, as it does in the room.
  const Host = defineComponent({
    setup() {
      if (withEditor) provideChannelEdit(edit);
      return () => h(Rows);
    },
  });
  wrapper = mount(Host, { attachTo: document.body });
  const rows = [...document.querySelectorAll<HTMLElement>("[data-channel-drop-id]")];
  rows.forEach((element, index) => {
    element.getBoundingClientRect = () => ({ top: index * 40, height: 40 }) as DOMRect;
  });
  document.elementFromPoint = (_x, y) => rows[Math.floor(y / 40)] ?? null;
}

const clicks: string[] = [];
const pointer = (type: string, y: number, init: PointerEventInit = {}) =>
  window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: 10, clientY: y, cancelable: true, ...init }));
const press = (channel: TreeChannel, y: number, init: PointerEventInit = {}) =>
  drag.onChannelPointerDown(channel, new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 10, clientY: y, ...init }));

beforeEach(() => {
  movable.value = true;
  clicks.length = 0;
  vi.mocked(edit.canDropChannel).mockReset().mockReturnValue(true);
  vi.mocked(edit.dropChannel).mockReset();
});
afterEach(() => wrapper?.unmount());

describe("useChannelDrag", () => {
  it("leaves a press that barely moves a click", () => {
    mountRows();
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 23);
    expect(drag.dragged.value).toBeNull();
    pointer("pointerup", 23);
    document.querySelector<HTMLElement>("[data-channel-drop-id='1']")!.click();
    expect(clicks).toEqual(["1"]);
    expect(edit.dropChannel).not.toHaveBeenCalled();
  });

  it("drops above, into or below a row by where on it the pointer is", () => {
    mountRows();
    for (const [y, zone] of [
      [45, "before"],
      [60, "into"],
      [75, "after"],
    ] as const) {
      press(CHANNELS[0]!, 20);
      pointer("pointermove", y);
      expect(drag.dragged.value?.id).toBe("1");
      expect(drag.dropZoneOf("2"), `y ${y}`).toBe(zone);
      expect(drag.dropZoneOf("1")).toBeUndefined();
      pointer("pointerup", y);
      expect(edit.dropChannel).toHaveBeenLastCalledWith(CHANNELS[0], CHANNELS[1], zone);
      expect(drag.dragged.value).toBeNull();
      expect(drag.dropZoneOf("2")).toBeUndefined();
    }
  });

  it("never drops into a spacer, only above or below it", () => {
    mountRows();
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 95);
    expect(drag.dropZoneOf("3")).toBe("before");
    pointer("pointermove", 105);
    expect(drag.dropZoneOf("3")).toBe("after");
    pointer("pointerup", 105);
  });

  it("marks nothing and moves nothing where the editor says it would be no move", () => {
    mountRows();
    vi.mocked(edit.canDropChannel).mockReturnValue(false);
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 60);
    expect(drag.dragged.value?.id).toBe("1");
    expect(drag.dropZoneOf("2")).toBeUndefined();
    pointer("pointerup", 60);
    expect(edit.dropChannel).not.toHaveBeenCalled();
  });

  it("swallows the click that ends a drag, so letting go joins no channel", () => {
    mountRows();
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 60);
    pointer("pointerup", 60);
    document.querySelector<HTMLElement>("[data-channel-drop-id='2']")!.click();
    expect(clicks).toEqual([]);
    document.querySelector<HTMLElement>("[data-channel-drop-id='2']")!.click();
    expect(clicks).toEqual(["2"]);
  });

  it("lets go without moving on Escape or when the pointer is taken away", () => {
    mountRows();
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 60);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(drag.dragged.value).toBeNull();
    pointer("pointerup", 60);
    document.querySelector<HTMLElement>("[data-channel-drop-id='2']")!.click();
    expect(clicks).toEqual([]);
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 60);
    pointer("pointercancel", 60);
    expect(drag.dragged.value).toBeNull();
    expect(edit.dropChannel).not.toHaveBeenCalled();
  });

  it("does not start for a finger, another button, without the right or outside a room", () => {
    mountRows();
    press(CHANNELS[0]!, 20, { pointerType: "touch" });
    pointer("pointermove", 60);
    press(CHANNELS[0]!, 20, { button: 2 });
    pointer("pointermove", 60);
    movable.value = false;
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 60);
    expect(drag.dragged.value).toBeNull();
    wrapper!.unmount();
    mountRows(false);
    press(CHANNELS[0]!, 20);
    pointer("pointermove", 60);
    expect(drag.dragged.value).toBeNull();
  });
});
