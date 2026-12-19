import { SETTING_LIMITS } from "../protocol/http/index.js";

/** Back-pressure limits for the gateway identity mint endpoint, admin-configurable and persisted. */
export interface IdentityMintPolicy {
  /** Highest security level a mint request may ask for. */
  maxLevel: number;
  /** Mint workers allowed to run at once. */
  concurrency: number;
  /** Waiters allowed to queue once concurrency is reached, beyond which requests are rejected. */
  queueDepth: number;
}

// Matches the web client baseline so a freshly minted identity needs no later upgrade to connect.
export const DEFAULT_IDENTITY_MINT_LEVEL: number = SETTING_LIMITS.identityMintMaxLevel.default;

export const DEFAULT_IDENTITY_MINT_POLICY: IdentityMintPolicy = {
  maxLevel: DEFAULT_IDENTITY_MINT_LEVEL,
  concurrency: SETTING_LIMITS.identityMintConcurrency.default,
  queueDepth: SETTING_LIMITS.identityMintQueueDepth.default,
};
