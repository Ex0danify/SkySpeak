// SHA-1 has 160 bits, no level above that can exist.
const MAX_SECURITY_LEVEL = 160;

/**
 * The level the server names in the `extra_msg` of its 519 refusal, which is the bare number (`24`). Anything else is
 * undefined, so the browser falls back to the plain error.
 */
export function requiredLevelFromNotice(extraMessage: string | undefined): number | undefined {
  const match = /^\s*(\d{1,3})\s*$/.exec(extraMessage ?? "");
  if (!match) return undefined;
  const level = Number(match[1]);
  return level >= 1 && level <= MAX_SECURITY_LEVEL ? level : undefined;
}
