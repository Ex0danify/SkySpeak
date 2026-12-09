import { onBeforeUnmount, ref } from "vue";
import { useChannelEdit, type ChannelDropZone } from "@/features/room/channelEditApi";
import type { TreeChannel } from "@/features/room/roomTypes";

// A press only becomes a drag after this much travel, so a click still joins the channel.
const DRAG_START_PX = 6;
// The outer quarters of a row put the channel above or below it, the middle makes it a subchannel.
const EDGE_SHARE = 0.25;

/**
 * Dragging a channel with the mouse or a pen to another place in the tree. The rows are buttons, which browsers do not
 * drag natively alike, so this follows the pointer itself. A finger scrolls the list instead and Escape lets go without
 * moving. Whoever cannot drag has the move dialog.
 */
export function useChannelDrag(channels: () => readonly TreeChannel[]) {
  const edit = useChannelEdit();
  const dragged = ref<TreeChannel | null>(null);
  const target = ref<{ id: string; zone: ChannelDropZone } | null>(null);
  let pressed: { channel: TreeChannel; pointerId: number; x: number; y: number } | null = null;

  function zoneAt(row: HTMLElement, over: TreeChannel, y: number): ChannelDropZone {
    const { top, height } = row.getBoundingClientRect();
    const share = height > 0 ? (y - top) / height : 0.5;
    // A spacer takes no subchannels.
    if (over.spacer) return share < 0.5 ? "before" : "after";
    if (share < EDGE_SHARE) return "before";
    return share > 1 - EDGE_SHARE ? "after" : "into";
  }

  function onMove(event: PointerEvent): void {
    if (!pressed || !edit || event.pointerId !== pressed.pointerId) return;
    if (!dragged.value && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < DRAG_START_PX) return;
    event.preventDefault();
    dragged.value = pressed.channel;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-channel-drop-id]");
    const over = row ? channels().find((candidate) => candidate.id === row.dataset.channelDropId) : undefined;
    const zone = row && over ? zoneAt(row, over, event.clientY) : undefined;
    target.value = over && zone && edit.canDropChannel(pressed.channel, over, zone) ? { id: over.id, zone } : null;
  }

  // The click that follows the release would join the channel it lands on.
  function swallowClick(): void {
    const swallow = (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 0);
  }

  function finish(drop: boolean, released = true): void {
    const channel = dragged.value;
    const to = target.value;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    pressed = null;
    dragged.value = null;
    target.value = null;
    if (!channel) return;
    // After Escape the button is still down, and its release clicks whatever is below.
    if (released) swallowClick();
    else window.addEventListener("pointerup", swallowClick, { once: true });
    const over = to ? channels().find((candidate) => candidate.id === to.id) : undefined;
    if (drop && to && over) void edit?.dropChannel(channel, over, to.zone);
  }

  function onUp(event: PointerEvent): void {
    if (event.pointerId === pressed?.pointerId) finish(true);
  }
  function onCancel(event: PointerEvent): void {
    if (event.pointerId === pressed?.pointerId) finish(false);
  }
  function onKey(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !dragged.value) return;
    event.stopPropagation();
    finish(false, false);
  }

  function onChannelPointerDown(channel: TreeChannel, event: PointerEvent): void {
    if (!edit?.can.value.move || event.button !== 0 || event.pointerType === "touch") return;
    finish(false);
    pressed = { channel, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  }

  onBeforeUnmount(() => finish(false));

  const dropZoneOf = (id: string): ChannelDropZone | undefined => (target.value?.id === id ? target.value.zone : undefined);
  return { dragged, onChannelPointerDown, dropZoneOf };
}
