import type { SpacerAlign } from "@/shared/lib/parseSpacer";
import { parseSpacer } from "@/shared/lib/parseSpacer";
import { MAX_CHANNEL_NAME_LENGTH } from "@/features/session";

/** A spacer's channel name taken apart. TeamSpeak tells channels apart by name, so equal spacers differ in the number. */
export interface SpacerParts {
  align: SpacerAlign;
  /** Digits, or empty for a name without a number. */
  number: string;
  /** The label, or the tile of a repeat spacer. */
  text: string;
}

const SPACER_NAME = /^\[(c|l|r|\*)?spacer(\d*)\](.*)$/i;
const LETTERS: Record<SpacerAlign, string> = { left: "l", center: "c", right: "r", repeat: "*" };
const ALIGNS = Object.keys(LETTERS) as SpacerAlign[];

/** Null for an ordinary channel name, with the same rule as `parseSpacer`: a repeat spacer needs a tile. */
export function splitSpacerName(name: string): SpacerParts | null {
  const match = SPACER_NAME.exec(name.trim());
  if (!match) return null;
  const letter = (match[1] ?? "l").toLowerCase();
  const align = ALIGNS.find((candidate) => LETTERS[candidate] === letter) ?? "left";
  const text = match[3] ?? "";
  if (align === "repeat") return text ? { align, number: match[2] ?? "", text } : null;
  return { align, number: match[2] ?? "", text: text.trim() };
}

export const spacerName = ({ align, number, text }: SpacerParts): string => `[${LETTERS[align]}spacer${number}]${text}`;

/** What to call a channel in a sentence. A spacer is named by what it shows, not by the bracket code in front. */
export function shownName(name: string): string {
  return parseSpacer(name)?.text || name;
}

/** The name with its own number when that is free, else with the lowest number that is. */
export function freeSpacerName(parts: SpacerParts, taken: ReadonlySet<string>): string {
  const own = spacerName(parts);
  if (parts.number && !taken.has(own)) return own;
  for (let number = 0; ; number += 1) {
    const candidate = spacerName({ ...parts, number: String(number) });
    if (!taken.has(candidate)) return candidate;
  }
}

/** How long the text may get. Room is kept for a number of three digits. */
export const spacerTextLimit = (align: SpacerAlign): number =>
  MAX_CHANNEL_NAME_LENGTH - spacerName({ align, number: "000", text: "" }).length;
