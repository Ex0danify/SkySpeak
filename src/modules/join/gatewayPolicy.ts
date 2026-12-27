import type { AccessMode } from "../../infra/persistence/database.js";
import type { IdentityMintPolicy } from "../../config/identityMintPolicy.js";
import type { LinkPreviewLimits } from "../../config/linkPreviewLimits.js";
import type { WebRtcAudioOptions } from "../../config/webrtcAudioOptions.js";
import type { PublicConfig } from "../../protocol/http/index.js";
import type { TeamSpeakTarget } from "../../shared/teamSpeakTarget.js";
import type { ConfiguredAccelerationRelay } from "../relay/index.js";

/** A server the administrator saved, with the password it needs. */
export interface ResolvedServer {
  id: string;
  name: string;
  target: TeamSpeakTarget;
  serverPassword: string;
}

/** What a managed invite grants once it is used. */
export interface ConsumedInvite {
  target: TeamSpeakTarget;
  serverPassword: string;
  channel: string;
}

/**
 * The settings the running gateway reads. The join path and the voice side own this port, the admin module
 * implements it, so nothing outside the console needs to know the console exists.
 */
export interface GatewayPolicy {
  isInitialized(): boolean;
  getPublicConfig(): Pick<
    PublicConfig,
    "version" | "initialized" | "siteName" | "welcomeTexts" | "privacyNoticeUrl" | "accessMode" | "servers"
  >;
  getAccessMode(): AccessMode;
  resolveServer(id: string): ResolvedServer | null;
  consumeManagedInvite(token: string, ip?: string): ConsumedInvite | null;
  getIdentityMintPolicy(): IdentityMintPolicy;
  getWebRtcAudioOptions(): WebRtcAudioOptions;
  getLinkPreviewLimits(): LinkPreviewLimits;
  getAccelerationRelayOptions(): ConfiguredAccelerationRelay[];
  /** The relay named by `relayId`, or the first usable one without an id. Undefined when there is none. */
  findAccelerationRelay(relayId?: string): ConfiguredAccelerationRelay | undefined;
}
