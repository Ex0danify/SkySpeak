import { VERSION_PROFILES, type VersionProfile, type VersionProfileName } from "../../lib/teamspeak/index.js";
import type { TsClientVersion } from "../../config/env.js";

/** Turns the operator's version config into the profile or explicit version the connection takes. */
export function resolveClientVersion(config?: TsClientVersion): { versionProfile?: VersionProfileName; version?: VersionProfile } {
  if (!config) return {};
  if (!config.override) return { versionProfile: config.profile };
  return { versionProfile: config.profile, version: { ...VERSION_PROFILES[config.profile], ...config.override } };
}
