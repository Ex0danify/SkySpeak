import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { probeServer, TSTransportError, type ProbeServerResult } from "../../lib/teamspeak/index.js";
import type { TSTarget } from "../../shared/teamSpeakTarget.js";

/**
 * What the admin "Test connection" can tell about the voice port. NO_ANSWER is silence (nothing
 * listens, firewall, server down), PROTOCOL_NEGOTIATION_FAILED means another service answered.
 */
export type ProbeErrorCode =
  "HOST_NOT_FOUND" | "UNREACHABLE" | "CONNECTION_REFUSED" | "NO_ANSWER" | "PROTOCOL_NEGOTIATION_FAILED" | "INTERNAL_ERROR";

export interface TSProbeResult {
  ok: true;
  latencyMs: number;
}

export interface TSProbeOptions {
  /** Packets sent before the port counts as silent. Default 3. */
  attempts?: number;
  /** How long each packet waits for its answer. Default 1000 ms. */
  attemptTimeoutMs?: number;
}

export class TSProbeError extends Error {
  constructor(
    readonly code: ProbeErrorCode,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "TSProbeError";
  }
}

/**
 * Checks that something speaks the TS protocol on the UDP voice port. No login, so no client and no
 * password check. Resolves with the round trip or throws.
 */
export async function probeTS(target: TSTarget, options: TSProbeOptions = {}): Promise<TSProbeResult> {
  const attempts = Math.max(1, Math.min(8, Math.floor(options.attempts ?? 3)));
  const attemptTimeoutMs = Math.max(50, Math.min(5_000, Math.floor(options.attemptTimeoutMs ?? 1_000)));
  const host = await resolveHost(target.host);
  let result: ProbeServerResult;
  try {
    result = await probeServer({ host, port: target.port }, { attempts, attemptTimeoutMs });
  } catch (error: unknown) {
    throw toProbeError(error);
  }
  if (result.answered) return { ok: true, latencyMs: Math.max(0, Math.round(result.latencyMs)) };
  throw result.reason === "unexpected"
    ? new TSProbeError("PROTOCOL_NEGOTIATION_FAILED", "Something answered on the voice port, but not with the TeamSpeak handshake")
    : new TSProbeError("NO_ANSWER", "Nothing answered on the voice port");
}

async function resolveHost(host: string): Promise<string> {
  if (isIP(host)) return host;
  try {
    return (await lookup(host)).address;
  } catch (error: unknown) {
    throw toProbeError(error);
  }
}

export function toProbeError(error: unknown): TSProbeError {
  if (error instanceof TSProbeError) return error;
  // A socket failure carries the system's error as its cause.
  const source = error instanceof TSTransportError ? error.cause : error;
  const code = typeof (source as { code?: unknown } | null)?.code === "string" ? (source as { code: string }).code : "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "EAI_NONAME") {
    return new TSProbeError("HOST_NOT_FOUND", "TeamSpeak host was not found", error);
  }
  if (code === "ECONNREFUSED") {
    return new TSProbeError("CONNECTION_REFUSED", "The host refused the packet: nothing listens on the voice port", error);
  }
  if (code === "EHOSTUNREACH" || code === "ENETUNREACH" || code === "ENETDOWN" || code === "EHOSTDOWN") {
    return new TSProbeError("UNREACHABLE", "TeamSpeak host is unreachable", error);
  }
  return new TSProbeError("INTERNAL_ERROR", "Connection test failed", error);
}
