import { afterEach, describe, expect, it, vi } from "vitest";
import { findLevelOffset } from "@/features/identity/offsetSearch";

afterEach(() => {
  globalThis.onmessage = null;
  vi.restoreAllMocks();
});

describe("offsetSearch worker", () => {
  it("answers each chunk request with the search result", async () => {
    const post = vi.spyOn(globalThis, "postMessage").mockImplementation(() => {});
    await import("@/features/identity/offsetSearch.worker");
    const request = { publicKey: "key", level: 4, start: "0", count: 4096 };
    globalThis.onmessage!.call(window, new MessageEvent("message", { data: request }));
    expect(post).toHaveBeenCalledWith({ offset: findLevelOffset(request) });
  });
});
