// The bounds and defaults of what an admin sets. The gateway refuses a value outside them, the web holds it back before it is sent.

export interface NumberLimit {
  readonly min: number;
  readonly max: number;
  readonly default: number;
}

/** The settings that are one whole number, by their name in the settings document. */
export const SETTING_LIMITS = {
  webRtcUdpStart: { min: 1024, max: 65535, default: 40000 },
  webRtcUdpEnd: { min: 1024, max: 65535, default: 40099 },
  identityMintMaxLevel: { min: 1, max: 24, default: 8 },
  identityMintConcurrency: { min: 1, max: 8, default: 2 },
  identityMintQueueDepth: { min: 0, max: 100, default: 20 },
  eventLogRetentionDays: { min: 1, max: 365, default: 90 },
  eventLogMaxRows: { min: 100, max: 50_000, default: 5000 },
  connectionRetentionDays: { min: 1, max: 365, default: 30 },
  connectionMaxRows: { min: 100, max: 100_000, default: 10_000 },
  logRetentionDays: { min: 1, max: 365, default: 30 },
  linkPreviewImageKib: { min: 64, max: 4096, default: 1024 },
  linkPreviewClickImageKib: { min: 1024, max: 32_768, default: 8192 },
  linkPreviewSvgKib: { min: 16, max: 1024, default: 128 },
  linkPreviewCacheKib: { min: 4096, max: 262_144, default: 32_768 },
} satisfies Record<string, NumberLimit>;

export const INVITE_LIMITS = {
  expiresInHours: { min: 1, max: 720, default: 24 },
  /** Zero means no limit. */
  maxUses: { min: 0, max: 10_000, default: 0 },
} satisfies Record<string, NumberLimit>;

/** Longest text the gateway takes, in characters. */
export const TEXT_LIMITS = {
  siteName: 80,
  welcomeText: 500,
  privacyNoticeUrl: 300,
  serverName: 80,
  relayName: 80,
  relayTarget: 300,
  inviteChannel: 100,
};

export const MIN_ADMIN_PASSWORD_LENGTH = 12;
export const MAX_WELCOME_LANGUAGES = 16;
export const MAX_RELAY_NODES = 16;
export const MIN_RELAY_TOKEN_LENGTH = 16;
