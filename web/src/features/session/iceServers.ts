import { normalizeScreenShareIceServers } from "@protocol";

export const SCREEN_SHARE_NEGOTIATION_TIMEOUT_MS = 15_000;
// Shared by every voice instance in the page.
let screenShareIceServers: RTCIceServer[] = normalizeScreenShareIceServers();

export function getScreenShareIceServers(): RTCIceServer[] {
  return screenShareIceServers;
}

export function setScreenShareIceServers(raw: unknown): void {
  screenShareIceServers = normalizeScreenShareIceServers(raw);
}
