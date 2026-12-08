import { describe, expect, it } from "vitest";
import { parseSpacer } from "@/shared/lib/parseSpacer";
import { freeSpacerName, spacerName, spacerTextLimit, splitSpacerName } from "@/features/room/channelEdit/spacerName";

describe("splitSpacerName", () => {
  it.each([
    ["[cspacer0]Games", { align: "center", number: "0", text: "Games" }],
    ["[lspacer12] Staff ", { align: "left", number: "12", text: "Staff" }],
    ["[spacer]Plain", { align: "left", number: "", text: "Plain" }],
    ["[RSPACER3]Right", { align: "right", number: "3", text: "Right" }],
    ["[*spacer7]- =", { align: "repeat", number: "7", text: "- =" }],
    ["[cspacer4]", { align: "center", number: "4", text: "" }],
  ])("takes %s apart", (name, parts) => {
    expect(splitSpacerName(name)).toEqual(parts);
  });

  it("knows an ordinary name, and a repeat spacer without a tile, for no spacer, like the tree does", () => {
    for (const name of ["Lobby", "spacer", "[cspacer", "[*spacer1]"]) {
      expect(splitSpacerName(name), name).toBeNull();
      expect(parseSpacer(name), name).toBeNull();
    }
  });
});

describe("spacerName", () => {
  it("builds a name the tree reads back the same way", () => {
    for (const align of ["left", "center", "right", "repeat"] as const) {
      const name = spacerName({ align, number: "2", text: "=" });
      expect(parseSpacer(name)).toEqual({ align, text: "=" });
      expect(splitSpacerName(name)).toEqual({ align, number: "2", text: "=" });
    }
  });

  it("leaves room for the longest name the server takes", () => {
    for (const align of ["left", "repeat"] as const) {
      const text = "x".repeat(spacerTextLimit(align));
      expect(spacerName({ align, number: "999", text }).length).toBe(40);
    }
  });
});

describe("freeSpacerName", () => {
  const parts = { align: "center", number: "", text: "---" } as const;

  it("gives a new spacer the lowest number that is free", () => {
    expect(freeSpacerName(parts, new Set())).toBe("[cspacer0]---");
    expect(freeSpacerName(parts, new Set(["[cspacer0]---", "[cspacer1]---", "[cspacer3]---"]))).toBe("[cspacer2]---");
  });

  it("keeps the number a spacer has while no other channel holds that name", () => {
    expect(freeSpacerName({ ...parts, number: "7" }, new Set(["[cspacer0]---"]))).toBe("[cspacer7]---");
    expect(freeSpacerName({ ...parts, number: "7" }, new Set(["[cspacer7]---"]))).toBe("[cspacer0]---");
  });

  it("tells two texts apart, so each starts at 0", () => {
    expect(freeSpacerName({ ...parts, text: "===" }, new Set(["[cspacer0]---"]))).toBe("[cspacer0]===");
  });
});
