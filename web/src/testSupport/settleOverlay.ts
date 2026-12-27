import { vi } from "vitest";
import { nextTick } from "vue";

/** Popover and tooltip content is loaded when it first opens, so wait for that import and the render after it. */
export async function settleOverlay(): Promise<void> {
  await vi.dynamicImportSettled();
  await nextTick();
}
