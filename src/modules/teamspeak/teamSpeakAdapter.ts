import type { TSProtocol } from "./teamSpeakProtocol.js";

export function detectTSProtocol(versionText: string): TSProtocol | null {
  const text = versionText.trim().toLowerCase();
  if (/teamspeak\s*6|(?:^|[^\d.])6\.\d+/.test(text)) return "ts6";
  if (/teamspeak\s*3|(?:^|\D)3\.\d+/.test(text)) return "ts3";
  return null;
}
