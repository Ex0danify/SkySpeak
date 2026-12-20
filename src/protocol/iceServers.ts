import type { ScreenShareIceServer } from "./screenShareFrames.js";

/** TeamSpeak's public ICE services are STUN-only, so media remains peer-to-peer. */
export const DEFAULT_SCREEN_SHARE_ICE_SERVERS: readonly ScreenShareIceServer[] = [
  { urls: "stun:turn.teamspeak.com:3478" },
  { urls: "stun:turn2.teamspeak.com:3478" },
];

const ICE_URL_PATTERN = /^(?:stun|stuns|turn|turns):/i;
const MAX_ICE_SERVER_COUNT = 8;
const MAX_ICE_URL_LENGTH = 512;
const MAX_ICE_CREDENTIAL_LENGTH = 512;

function iceUrls(value: unknown): string[] {
  const urls = (Array.isArray(value) ? value : [value])
    .filter((url): url is string => typeof url === "string")
    .map((url) => url.trim())
    .filter((url) => url.length > 0 && url.length <= MAX_ICE_URL_LENGTH && ICE_URL_PATTERN.test(url));
  return [...new Set(urls)];
}

function iceCredential(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= MAX_ICE_CREDENTIAL_LENGTH ? value : undefined;
}

function iceServer(raw: unknown): ScreenShareIceServer | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const candidate = raw as Record<string, unknown>;
  const urls = iceUrls(candidate.urls);
  if (!urls.length) return undefined;
  const username = iceCredential(candidate.username);
  const credential = iceCredential(candidate.credential);
  return {
    urls: urls.length === 1 ? urls[0] : urls,
    ...(username !== undefined ? { username } : {}),
    ...(credential !== undefined ? { credential } : {}),
  };
}

/** ICE config stays server-owned and bounded. TURN only as an explicitly configured external server, never the gateway.
 *  Anything that is not a usable list gives the defaults. */
export function normalizeScreenShareIceServers(value?: unknown): ScreenShareIceServer[] {
  const normalized: ScreenShareIceServer[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(value) ? value : []) {
    const server = iceServer(raw);
    if (!server) continue;
    const key = JSON.stringify([server.urls, server.username ?? ""]);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(server);
    if (normalized.length >= MAX_ICE_SERVER_COUNT) break;
  }
  return normalized.length ? normalized : DEFAULT_SCREEN_SHARE_ICE_SERVERS.map((server) => ({ ...server }));
}
