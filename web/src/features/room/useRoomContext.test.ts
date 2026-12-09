import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h } from "vue";
import { provideRoomSession, useRoomContext } from "@/features/room/useRoomContext";
import type { RoomSession } from "@/features/room/roomTypes";

function mountTree(provided: RoomSession | null) {
  let injected: RoomSession | undefined;
  const Child = defineComponent({
    setup() {
      injected = useRoomContext();
      return () => h("div");
    },
  });
  const Parent = defineComponent({
    setup() {
      if (provided) provideRoomSession(provided);
      return () => h(Child);
    },
  });
  createApp(Parent).mount(document.createElement("div"));
  return injected;
}

afterEach(() => vi.restoreAllMocks());

describe("useRoomContext", () => {
  it("returns the session a parent provided", () => {
    const session = { session: {}, roster: {}, chat: {}, audio: {}, screenShare: {}, actions: {} } as unknown as RoomSession;
    expect(mountTree(session)).toBe(session);
  });

  it("throws a clear error without a provider", () => {
    // Vue reports the setup function that threw before it passes the error on.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => mountTree(null)).toThrow(/provideRoomSession/);
    expect(warn.mock.calls).toHaveLength(1);
    expect(warn.mock.calls[0]![0]).toContain("setup function");
  });
});
