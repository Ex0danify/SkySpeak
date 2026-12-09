import type { ChannelDropZone } from "@/features/room/channelEditApi";
import type { TreeChannel } from "@/features/room/roomTypes";

/** Where a channel sits: below a parent, "0" for the top level, after a sibling, "0" for the first place. */
export interface ChannelPlace {
  parentId: string;
  order: string;
}

type Tree = readonly TreeChannel[];

/** The channels below one parent in the order shown, without `exceptId`. */
export function siblingsOf(tree: Tree, parentId: string, exceptId = ""): TreeChannel[] {
  return tree.filter((candidate) => candidate.parentID === parentId && candidate.id !== exceptId);
}

/** The channel and everything below it. */
export function subtreeIds(tree: Tree, id: string): Set<string> {
  const ids = new Set([id]);
  // The tree lists a parent ahead of its children, so one pass reaches every depth.
  for (const candidate of tree) if (ids.has(candidate.parentID)) ids.add(candidate.id);
  return ids;
}

export function placeOf(tree: Tree, channel: TreeChannel): ChannelPlace {
  const siblings = siblingsOf(tree, channel.parentID);
  const index = siblings.findIndex((sibling) => sibling.id === channel.id);
  return { parentId: channel.parentID, order: siblings[index - 1]?.id ?? "0" };
}

export const samePlace = (a: ChannelPlace, b: ChannelPlace): boolean => a.parentId === b.parentId && a.order === b.order;

/** The channels it can go below: not itself, nothing of its own subtree, and no spacer, which has no subchannels. */
export function parentChoices(tree: Tree, channel: TreeChannel): TreeChannel[] {
  const own = subtreeIds(tree, channel.id);
  return tree.filter((candidate) => !candidate.spacer && !own.has(candidate.id));
}

/** The last place below a parent, where something new or moved in lands. */
export const lastPlace = (tree: Tree, parentId: string, exceptId = ""): ChannelPlace => ({
  parentId,
  order: siblingsOf(tree, parentId, exceptId).at(-1)?.id ?? "0",
});

/**
 * Where a channel dropped on `target` goes: above or below it among its siblings, or into it as the last subchannel.
 * Null where that is no move: onto itself or its own subtree, into a spacer, a spacer away from the top level, or the
 * place it already has.
 */
export function dropPlace(tree: Tree, channel: TreeChannel, target: TreeChannel, zone: ChannelDropZone): ChannelPlace | null {
  if (subtreeIds(tree, channel.id).has(target.id)) return null;
  if (zone === "into" && target.spacer) return null;
  const siblings = siblingsOf(tree, target.parentID, channel.id);
  const above = siblings[siblings.findIndex((sibling) => sibling.id === target.id) - 1]?.id ?? "0";
  const place =
    zone === "into" ? lastPlace(tree, target.id, channel.id) : { parentId: target.parentID, order: zone === "after" ? target.id : above };
  if (channel.spacer && place.parentId !== "0") return null;
  return samePlace(place, placeOf(tree, channel)) ? null : place;
}
