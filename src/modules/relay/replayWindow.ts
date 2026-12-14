const WINDOW_SIZE = 64;

/** Accepts each sequence number once. Datagrams overtake each other, so a late one still counts while it is recent. */
export function createReplayWindow(first: number): (sequence: number) => boolean {
  let highest = first;
  const seen = new Set<number>([first]);
  return (sequence) => {
    if (sequence <= highest - WINDOW_SIZE || seen.has(sequence)) return false;
    seen.add(sequence);
    if (sequence > highest) {
      highest = sequence;
      for (const old of seen) if (old <= highest - WINDOW_SIZE) seen.delete(old);
    }
    return true;
  };
}
