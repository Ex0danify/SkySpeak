import { existsSync } from "node:fs";

/** A missing or malformed variable. The message says which one, and is shown to the operator as it is. */
export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

/**
 * Loads a `.env` file into `process.env`; a variable that is already set wins over the file.
 * Returns whether the file exists. Containers have no file and get their variables from the runtime.
 */
export function loadEnvFile(path: string): boolean {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}

// Before 1.0 the variables were called WEBSPEAK_*, and an old .env would otherwise only show up as missing variables.
// Variables added since then may be left out of an older .env, those keep their default (see readGatewayEnv).
const RENAMED_PREFIX = "WEBSPEAK_";

/**
 * There are no built-in defaults: `.env.example` is the one place they live, and a variable that is not set at all
 * stops the start. An empty value counts as set, for the variables `.env.example` leaves empty.
 */
function requireSet(env: NodeJS.ProcessEnv, names: string[]): void {
  const missing = names.filter((name) => env[name] === undefined);
  if (missing.length === 0) return;
  if (Object.keys(env).some((name) => name.startsWith(RENAMED_PREFIX))) {
    throw new EnvError(
      "The WEBSPEAK_* variables are now called SKYSPEAK_*. Rename them in .env or the environment, .env.example lists all of them.",
    );
  }
  throw new EnvError(
    `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not set. Copy .env.example to .env (next to package.json) and keep ` +
      "every variable in it, or set them in the environment.",
  );
}

function text(env: NodeJS.ProcessEnv, name: string): string {
  return env[name]?.trim() ?? "";
}

function requireText(env: NodeJS.ProcessEnv, name: string): string {
  const value = text(env, name);
  if (!value) throw new EnvError(`${name} must not be empty`);
  return value;
}

export function parsePort(value: string, name: string): number {
  const port = /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new EnvError(`${name} must be a port between 1 and 65535`);
  return port;
}

/** A switch is 1 or 0, anything else is a typo that would otherwise silently count as off. */
export function parseSwitch(value: string, name: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new EnvError(`${name} must be 1 or 0`);
}

const STUN_URL_PATTERN = /^stun:(\[[0-9a-f:.]+\]|[^\s:/?[\]]+)(:\d{1,5})?$/i;
const MAX_STUN_SERVERS = 8;

/** Comma or space separated `stun:host[:port]` URLs, empty for none. A typo stops the start, a server that is silently skipped is hard to notice. */
export function parseStunServers(value: string, name: string): string[] {
  const urls = [...new Set(value.split(/[\s,]+/).filter(Boolean))];
  const invalid = urls.find((url) => !STUN_URL_PATTERN.test(url));
  if (invalid) throw new EnvError(`${name} takes stun:host or stun:host:port URLs, ${invalid} is not one`);
  if (urls.length > MAX_STUN_SERVERS) throw new EnvError(`${name} takes at most ${MAX_STUN_SERVERS} servers`);
  return urls;
}

/**
 * ICE servers for screen sharing, as a JSON array or a comma or space separated list of URLs. The entries are
 * checked where they are used, undefined means the built-in defaults.
 */
export function parseScreenShareIceServers(value: string): unknown[] | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return value
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((urls) => ({ urls }));
  }
}

const TS_CLIENT_PROFILES = ["ts3", "ts6"] as const;
export type TsClientProfile = (typeof TS_CLIENT_PROFILES)[number];

export interface TsClientVersion {
  /** The built-in version profile to present. */
  profile: TsClientProfile;
  /** Operator-supplied build and signature that replace the profile's, e.g. for a client newer than the build. */
  override?: { version: string; platform: string; sign: string };
}

function parseTsClientProfile(value: string): TsClientProfile {
  const profile = value.trim().toLowerCase();
  if ((TS_CLIENT_PROFILES as readonly string[]).includes(profile)) return profile as TsClientProfile;
  throw new EnvError(`SKYSPEAK_TS_CLIENT_VERSION_PROFILE must be one of ${TS_CLIENT_PROFILES.join(", ")}`);
}

/** `version|platform|sign`, or empty for the profile's own values. */
function parseTsClientOverride(value: string): TsClientVersion["override"] {
  const raw = value.trim();
  if (!raw) return undefined;
  const parts = raw.split("|").map((part) => part.trim());
  if (parts.length !== 3 || parts.some((part) => part === "")) {
    throw new EnvError("SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE must be empty or version|platform|sign");
  }
  return { version: parts[0], platform: parts[1], sign: parts[2] };
}

export function readTsClientVersion(env: NodeJS.ProcessEnv = process.env): TsClientVersion {
  return {
    profile: parseTsClientProfile(text(env, "SKYSPEAK_TS_CLIENT_VERSION_PROFILE")),
    override: parseTsClientOverride(text(env, "SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE")),
  };
}

export type RunMode = "gateway" | "relay";

export function readMode(env: NodeJS.ProcessEnv = process.env): RunMode {
  requireSet(env, ["SKYSPEAK_MODE"]);
  const mode = text(env, "SKYSPEAK_MODE").toLowerCase();
  if (mode !== "gateway" && mode !== "relay") throw new EnvError("SKYSPEAK_MODE must be gateway or relay");
  return mode;
}

/** The data directory alone, for commands that open the database without starting the gateway. */
export function readDataDir(env: NodeJS.ProcessEnv = process.env): string {
  requireSet(env, ["SKYSPEAK_DATA_DIR"]);
  return requireText(env, "SKYSPEAK_DATA_DIR");
}

export interface GatewayEnv {
  /** The address to listen on, undefined for all interfaces. */
  host: string | undefined;
  port: number;
  /** As written; a relative path is relative to the install directory. */
  dataDir: string;
  trustProxy: boolean;
  /** Not required, only the diagnostic bundle reports it. */
  nodeEnv: string | undefined;
  /** Parsed, not yet normalized. Undefined for the defaults. */
  screenShareIceServers: unknown[] | undefined;
  /** STUN servers the gateway asks for its own public address when WebRTC audio is on. None by default, so it contacts no third party. */
  webrtcStunServers: string[];
  /** The raw bootstrap credentials, checked where the account is created. Only used on a fresh database. */
  adminUsername: string;
  adminPassword: string | undefined;
  tsClientVersion: TsClientVersion;
}

export function readGatewayEnv(env: NodeJS.ProcessEnv = process.env): GatewayEnv {
  requireSet(env, [
    "SKYSPEAK_ADMIN_USERNAME",
    "SKYSPEAK_ADMIN_PASSWORD",
    "SKYSPEAK_HOST",
    "SKYSPEAK_PORT",
    "SKYSPEAK_DATA_DIR",
    "SKYSPEAK_TRUST_PROXY",
    "SKYSPEAK_SCREEN_SHARE_ICE_SERVERS",
    "SKYSPEAK_TS_CLIENT_VERSION_PROFILE",
    "SKYSPEAK_TS_CLIENT_VERSION_OVERRIDE",
  ]);
  return {
    host: text(env, "SKYSPEAK_HOST") || undefined,
    port: parsePort(text(env, "SKYSPEAK_PORT"), "SKYSPEAK_PORT"),
    dataDir: requireText(env, "SKYSPEAK_DATA_DIR"),
    trustProxy: parseSwitch(text(env, "SKYSPEAK_TRUST_PROXY"), "SKYSPEAK_TRUST_PROXY"),
    nodeEnv: env.NODE_ENV || undefined,
    screenShareIceServers: parseScreenShareIceServers(text(env, "SKYSPEAK_SCREEN_SHARE_ICE_SERVERS")),
    webrtcStunServers: parseStunServers(text(env, "SKYSPEAK_WEBRTC_STUN_SERVERS"), "SKYSPEAK_WEBRTC_STUN_SERVERS"),
    adminUsername: text(env, "SKYSPEAK_ADMIN_USERNAME"),
    adminPassword: env.SKYSPEAK_ADMIN_PASSWORD || undefined,
    tsClientVersion: readTsClientVersion(env),
  };
}

export interface RelayEnv {
  token: string;
  host: string;
  port: number;
  allowPrivate: boolean;
}

export function readRelayEnv(env: NodeJS.ProcessEnv = process.env): RelayEnv {
  requireSet(env, ["SKYSPEAK_RELAY_TOKEN", "SKYSPEAK_RELAY_HOST", "SKYSPEAK_RELAY_PORT", "SKYSPEAK_RELAY_ALLOW_PRIVATE"]);
  return {
    token: requireText(env, "SKYSPEAK_RELAY_TOKEN"),
    host: requireText(env, "SKYSPEAK_RELAY_HOST"),
    port: parsePort(text(env, "SKYSPEAK_RELAY_PORT"), "SKYSPEAK_RELAY_PORT"),
    allowPrivate: parseSwitch(text(env, "SKYSPEAK_RELAY_ALLOW_PRIVATE"), "SKYSPEAK_RELAY_ALLOW_PRIVATE"),
  };
}
