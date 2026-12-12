import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reloadOncePerBuild } from "@/shared/services/pageReload";

let reload: ReturnType<typeof vi.fn>;

beforeEach(() => {
  reload = vi.fn();
  vi.stubGlobal("location", { reload });
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("reloadOncePerBuild", () => {
  it("reloads a build once per tab, so a cache that keeps serving it cannot loop", () => {
    expect(reloadOncePerBuild("a")).toBe(true);
    expect(reloadOncePerBuild("a")).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads again for the next build when that one does not match either", () => {
    reloadOncePerBuild("a");
    expect(reloadOncePerBuild("b")).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does not reload when the tab cannot remember it, which would loop", () => {
    const refuse = () => {
      throw new DOMException("refused", "SecurityError");
    };
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: refuse });
    expect(reloadOncePerBuild("a")).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
