import { describe, expect, it } from "vitest";
import type { TreeChannel } from "@/features/room/roomTypes";
import { dropPlace, lastPlace, parentChoices, placeOf, siblingsOf, subtreeIds } from "@/features/room/channelEdit/channelPlace";

const row = (id: string, parentID: string, depth = 0, extra: Partial<TreeChannel> = {}): TreeChannel => ({
  id,
  parentID,
  order: "0",
  description: "",
  name: `channel ${id}`,
  depth,
  members: [],
  rootId: id,
  isLastChild: false,
  ancestorLines: [],
  ...extra,
});

// 1, 2 with 3 (with 6 below) and 4, then the spacer 5 and 7.
const TREE = [
  row("1", "0"),
  row("2", "0"),
  row("3", "2", 1),
  row("6", "3", 2),
  row("4", "2", 1),
  row("5", "0", 0, { spacer: { align: "center", text: "x" } }),
  row("7", "0"),
];
const at = (id: string) => TREE.find((channel) => channel.id === id)!;
const ids = (channels: TreeChannel[]) => channels.map((channel) => channel.id);

describe("reading the tree", () => {
  it("lists siblings in the order shown, without the one left out", () => {
    expect(ids(siblingsOf(TREE, "0"))).toEqual(["1", "2", "5", "7"]);
    expect(ids(siblingsOf(TREE, "2", "3"))).toEqual(["4"]);
    expect(siblingsOf(TREE, "7")).toEqual([]);
  });

  it("collects a channel with everything below it", () => {
    expect([...subtreeIds(TREE, "2")]).toEqual(["2", "3", "6", "4"]);
    expect([...subtreeIds(TREE, "7")]).toEqual(["7"]);
  });

  it("knows the place of a channel by the sibling above it", () => {
    expect(placeOf(TREE, at("1"))).toEqual({ parentId: "0", order: "0" });
    expect(placeOf(TREE, at("5"))).toEqual({ parentId: "0", order: "2" });
    expect(placeOf(TREE, at("4"))).toEqual({ parentId: "2", order: "3" });
  });

  it("puts what comes in at the end", () => {
    expect(lastPlace(TREE, "0")).toEqual({ parentId: "0", order: "7" });
    expect(lastPlace(TREE, "0", "7")).toEqual({ parentId: "0", order: "5" });
    expect(lastPlace(TREE, "7")).toEqual({ parentId: "7", order: "0" });
  });

  it("offers as parents neither the channel, nor its subtree, nor a spacer", () => {
    expect(ids(parentChoices(TREE, at("2")))).toEqual(["1", "7"]);
    expect(ids(parentChoices(TREE, at("6")))).toEqual(["1", "2", "3", "4", "7"]);
  });
});

describe("dropPlace", () => {
  it("puts a channel above or below the row it is dropped on", () => {
    expect(dropPlace(TREE, at("7"), at("1"), "before")).toEqual({ parentId: "0", order: "0" });
    expect(dropPlace(TREE, at("7"), at("1"), "after")).toEqual({ parentId: "0", order: "1" });
    expect(dropPlace(TREE, at("7"), at("4"), "before")).toEqual({ parentId: "2", order: "3" });
    expect(dropPlace(TREE, at("1"), at("5"), "after")).toEqual({ parentId: "0", order: "5" });
  });

  it("does not count the dragged channel as the sibling above", () => {
    // Above 5 sits 2, which is what is being moved to below 7.
    expect(dropPlace(TREE, at("2"), at("7"), "before")).toEqual({ parentId: "0", order: "5" });
    expect(dropPlace(TREE, at("3"), at("4"), "after")).toEqual({ parentId: "2", order: "4" });
  });

  it("makes it the last subchannel of the row it is dropped into", () => {
    expect(dropPlace(TREE, at("7"), at("2"), "into")).toEqual({ parentId: "2", order: "4" });
    expect(dropPlace(TREE, at("7"), at("1"), "into")).toEqual({ parentId: "1", order: "0" });
    expect(dropPlace(TREE, at("3"), at("2"), "into")).toEqual({ parentId: "2", order: "4" });
  });

  it("is no move onto itself, its own subtree or the place it has", () => {
    for (const zone of ["before", "after", "into"] as const) {
      expect(dropPlace(TREE, at("2"), at("2"), zone), zone).toBeNull();
      expect(dropPlace(TREE, at("2"), at("6"), zone), zone).toBeNull();
    }
    expect(dropPlace(TREE, at("2"), at("1"), "after")).toBeNull();
    expect(dropPlace(TREE, at("2"), at("5"), "before")).toBeNull();
    expect(dropPlace(TREE, at("4"), at("2"), "into")).toBeNull();
  });

  it("keeps subchannels out of a spacer and a spacer at the top level", () => {
    expect(dropPlace(TREE, at("7"), at("5"), "into")).toBeNull();
    expect(dropPlace(TREE, at("5"), at("2"), "into")).toBeNull();
    expect(dropPlace(TREE, at("5"), at("3"), "after")).toBeNull();
    expect(dropPlace(TREE, at("5"), at("1"), "before")).toEqual({ parentId: "0", order: "0" });
  });
});
