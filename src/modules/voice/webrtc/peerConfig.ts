import { RTCPeerConnection, useOPUS } from "werift";

type PeerConfig = NonNullable<ConstructorParameters<typeof RTCPeerConnection>[0]>;

export interface WebRtcPeerConfigOptions {
  udpPortRange: [number, number];
  /** IPv4 addresses advertised as extra host candidates, never a host name. */
  publicAddresses?: string[] | undefined;
  /** `stun:` URLs the operator configured. */
  stunServers?: string[] | undefined;
}

/**
 * Host candidates only unless the operator names STUN servers. werift falls back to a public STUN server of its own
 * when it is given none, even for an empty `iceServers`, so that fallback has to be switched off explicitly.
 */
export function webRtcPeerConfig({ udpPortRange, publicAddresses, stunServers }: WebRtcPeerConfigOptions): PeerConfig {
  return {
    iceServers: (stunServers ?? []).map((urls) => ({ urls })),
    iceUseDefaultStunServer: false,
    codecs: { audio: [useOPUS()] },
    iceUseIpv4: true,
    iceUseIpv6: false,
    iceUseTcp: false,
    icePortRange: [...udpPortRange],
    ...(publicAddresses?.length ? { iceAdditionalHostAddresses: publicAddresses } : {}),
  };
}
