import { describe, expect, it } from "vitest";
import { FlowTimes } from "./flowTimes.js";

describe("FlowTimes", () => {
  it("has no times and no pause before the first move", () => {
    expect(new FlowTimes()).toMatchObject({ firstAt: null, lastAt: null, maxGapMs: 0 });
  });

  it("keeps the first time, the last time and the longest pause", () => {
    const flow = new FlowTimes();
    for (const at of [100, 120, 200, 210]) flow.touch(at);
    expect(flow).toMatchObject({ firstAt: 100, lastAt: 210, maxGapMs: 80 });
  });

  it("measures the pause on the tick and rounds it", () => {
    const flow = new FlowTimes();
    flow.touch(5_000, 1.2);
    flow.touch(9_000, 21.8);
    expect(flow).toMatchObject({ firstAt: 5_000, lastAt: 9_000, maxGapMs: 21 });
  });
});
