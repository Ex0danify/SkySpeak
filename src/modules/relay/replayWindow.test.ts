import { describe, expect, it } from "vitest";
import { createReplayWindow } from "./replayWindow.js";

describe("replay window", () => {
  it("refuses the number it started with and any repeat", () => {
    const accept = createReplayWindow(1);
    expect([accept(1), accept(2), accept(2)]).toEqual([false, true, false]);
  });

  it("takes a late number once while it is recent", () => {
    const accept = createReplayWindow(1);
    expect([accept(100), accept(37), accept(37)]).toEqual([true, true, false]);
  });

  it("refuses a number that fell out of the window", () => {
    const accept = createReplayWindow(1);
    expect([accept(100), accept(36)]).toEqual([true, false]);
  });
});
