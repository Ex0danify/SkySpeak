import { SETTING_LIMITS } from "../protocol/http/index.js";

/** Default WebRTC media port range used by the gateway and its Docker image. */
export const DEFAULT_WEBRTC_UDP_PORT_RANGE: [number, number] = [SETTING_LIMITS.webRtcUdpStart.default, SETTING_LIMITS.webRtcUdpEnd.default];

// Public alias for callers of the original fixed-range name.
export const WEBRTC_UDP_PORT_RANGE = DEFAULT_WEBRTC_UDP_PORT_RANGE;

// WebRTC is served by this process. The default range is also published by the bundled Docker
// Compose file, admins can change it in the console before enabling WebRTC.
export interface WebRtcAudioOptions {
  enabled: boolean;
  udpPortRange?: [number, number];
  /** `stun:` URLs from the environment. Without any the gateway asks nobody for its public address. */
  stunServers?: string[];
}
