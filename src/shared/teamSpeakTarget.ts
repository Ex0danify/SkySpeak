export const DEFAULT_TEAM_SPEAK_PORT = 9987;

export interface TSTarget {
  host: string;
  port: number;
}

export class InvalidTSTargetError extends Error {
  constructor(message = "Invalid TeamSpeak server address") {
    super(message);
    this.name = "InvalidTSTargetError";
  }
}

/** Parse a user-facing TeamSpeak target such as example.com:9988 or [2001:db8::1]:9988. */
export function parseTSTarget(value: string, fallbackPort = DEFAULT_TEAM_SPEAK_PORT): TSTarget {
  const input = value.trim();
  if (!input) throw new InvalidTSTargetError("TeamSpeak server address is required");

  if (input.startsWith("[")) {
    const closingBracket = input.indexOf("]");
    if (closingBracket < 0) throw new InvalidTSTargetError("IPv6 addresses must close with ]");
    const host = input.slice(1, closingBracket);
    const suffix = input.slice(closingBracket + 1);
    if (suffix && !suffix.startsWith(":")) {
      throw new InvalidTSTargetError("Invalid port separator after IPv6 address");
    }
    return createTarget(host, suffix ? suffix.slice(1) : fallbackPort);
  }

  const colon = input.indexOf(":");
  if (colon < 0) return createTarget(input, fallbackPort);
  if (input.indexOf(":", colon + 1) >= 0) {
    throw new InvalidTSTargetError("IPv6 addresses must use bracket notation");
  }
  return createTarget(input.slice(0, colon), input.slice(colon + 1));
}

export function formatTSTarget(target: TSTarget): string {
  return target.host.includes(":") ? `[${target.host}]:${target.port}` : `${target.host}:${target.port}`;
}

export function tsTargetKey(target: TSTarget): string {
  return formatTSTarget(target).toLowerCase();
}

function createTarget(hostValue: string, portValue: string | number): TSTarget {
  const host = hostValue.trim().toLowerCase();
  if (!host || host.length > 255 || /[\s/\\?#@[\]]/.test(host)) {
    throw new InvalidTSTargetError("Invalid TeamSpeak server address");
  }
  if (host.includes(":")) {
    // A raw IPv6 host is valid only when it came from bracket notation.
    if (!host.split(":").every((part) => /^[0-9a-f]*$/i.test(part))) {
      throw new InvalidTSTargetError("Invalid IPv6 server address");
    }
  } else if (!/^[a-z0-9._-]+$/i.test(host)) {
    throw new InvalidTSTargetError("Invalid TeamSpeak server address");
  }

  const portText = String(portValue).trim();
  if (!/^\d+$/.test(portText)) throw new InvalidTSTargetError("TeamSpeak port must be a number");
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new InvalidTSTargetError("TeamSpeak port must be between 1 and 65535");
  }
  return { host, port };
}
