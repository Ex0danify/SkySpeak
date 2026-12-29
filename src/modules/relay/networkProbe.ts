import { spawn } from "node:child_process";
import type { TSPingErrorCode } from "../../protocol/index.js";

export interface TSPingAttempt {
  ok: boolean;
  latencyMs: number | null;
  errorCode?: TSPingErrorCode;
}

export interface TSPingResult {
  ok: boolean;
  latencyMs: number | null;
  packetLossPercent: number;
  attempts: number;
  successfulAttempts: number;
  samples: number[];
  errorCode?: TSPingErrorCode;
}

export type TSCommandExecutor = (command: string, timeoutMs?: number) => Promise<unknown>;

export type HostPingExecutor = (host: string, timeoutMs: number) => Promise<number>;

/**
 * Measure a connected TeamSpeak session over the protocol's own command channel.
 * Voice is UDP, so a TCP connect to 9987 is no reachability test and shows fake packet loss.
 */
export async function pingTSSession(execute: TSCommandExecutor, timeoutMs = 1_500): Promise<TSPingAttempt> {
  const startedAt = Date.now();
  try {
    // read-only and works on TS3 and TS6
    await execute("version", timeoutMs);
    return { ok: true, latencyMs: Math.max(0, Date.now() - startedAt) };
  } catch (error: unknown) {
    return {
      ok: false,
      latencyMs: null,
      errorCode: classifyProbeError(error),
    };
  }
}

export async function collectTSPings(probe: () => Promise<TSPingAttempt>, options: { attempts?: number } = {}): Promise<TSPingResult> {
  const attempts = Math.max(1, Math.min(8, Math.floor(options.attempts ?? 4)));
  const results: TSPingAttempt[] = [];
  // Sequential, so we measure the real path without several temporary sessions.
  for (let index = 0; index < attempts; index += 1) {
    results.push(await probe());
  }
  return summarizeTSPings(results, attempts);
}

/**
 * Ping the TeamSpeak host from this machine without a TS client. Host diagnostic only,
 * it says nothing about the voice port (probeTS decides that).
 */
export async function pingTSHost(
  host: string,
  options: { attempts?: number; timeoutMs?: number; execute?: HostPingExecutor } = {},
): Promise<TSPingResult> {
  const timeoutMs = Math.max(250, Math.min(5_000, Math.floor(options.timeoutMs ?? 1_000)));
  const execute = options.execute ?? pingHostOnce;
  return collectTSPings(
    async () => {
      try {
        return { ok: true, latencyMs: await execute(host, timeoutMs) };
      } catch (error: unknown) {
        return { ok: false, latencyMs: null, errorCode: classifyProbeError(error) };
      }
    },
    { attempts: options.attempts ?? 4 },
  );
}

export function summarizeTSPings(results: TSPingAttempt[], attempts = results.length): TSPingResult {
  const normalizedAttempts = Math.max(1, attempts);
  const samples = results
    .filter((result): result is TSPingAttempt & { latencyMs: number } => result.ok && result.latencyMs !== null)
    .map((result) => result.latencyMs)
    .sort((left, right) => left - right);
  const errorCode = results.find((result) => result.errorCode)?.errorCode;

  return {
    ok: samples.length > 0,
    latencyMs: samples.length ? samples[Math.floor(samples.length / 2)] : null,
    packetLossPercent: Math.round(((normalizedAttempts - samples.length) / normalizedAttempts) * 100),
    attempts: normalizedAttempts,
    successfulAttempts: samples.length,
    samples,
    ...(errorCode ? { errorCode } : {}),
  };
}

function classifyProbeError(error: unknown): TSPingErrorCode {
  const text = error instanceof Error ? error.message : String(error);
  const lower = text.toLowerCase();
  if (/enoent|spawn\s+(?:ping(?:\.exe)?|ping)\s+.*not found|command not found/.test(lower)) return "PING_UNAVAILABLE";
  if (/enotfound|eai_again|getaddrinfo|host not found|unknown host|could not find host|name or service not known/.test(lower))
    return "HOST_NOT_FOUND";
  if (/timeout|timed out|packet ack timeout|idle timeout/.test(lower)) return "TIMEOUT";
  // Keep the keywords narrow, bare words like password or denied show up in unrelated
  // ping output and would send the user to the wrong fix.
  if (/invalid password|password (?:required|incorrect|wrong|rejected)|authentication failed|invalid credential/.test(lower))
    return "INVALID_PASSWORD";
  if (
    /protocol (?:version )?(?:mismatch|not supported|error)|version (?:is )?(?:outdated|too old|not supported)|handshake (?:failed|error|timeout)|negotiation failed/.test(
      lower,
    )
  )
    return "PROTOCOL_NEGOTIATION_FAILED";
  if (
    /server (?:is )?full|slot limit|client protocol limit|banned?|flooding|server rejected|connection (?:denied|refused) by (?:the )?server/.test(
      lower,
    )
  )
    return "SERVER_REJECTED";
  return "UNREACHABLE";
}

function pingHostOnce(host: string, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const windows = process.platform === "win32";
    const command = windows ? "ping.exe" : "ping";
    const args = windows
      ? ["-n", "1", "-w", String(timeoutMs), host]
      : ["-c", "1", "-W", String(Math.max(1, Math.ceil(timeoutMs / 1_000))), host];
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    const timer = setTimeout(
      () =>
        finish(() => {
          child.kill();
          reject(new Error("ping timeout"));
        }),
      timeoutMs + 250,
    );
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      output += chunk;
    });
    child.once("error", (error) => finish(() => reject(error)));
    child.once("close", (code) =>
      finish(() => {
        const latencyMs = parsePingLatency(output);
        if (code === 0 && latencyMs !== null) {
          resolve(latencyMs);
          return;
        }
        reject(new Error(output.trim() || `ping exited with code ${code ?? "unknown"}`));
      }),
    );
  });
}

/**
 * Round-trip ms from ping output in any language, or null. Windows translates the time label
 * but keeps TTL=, so the number before it wins. Unix prints time=12.3 ms.
 */
export function parsePingLatency(output: string): number | null {
  const match = output.match(/[=<]\s*(\d+(?:[.,]\d+)?)\s*[^\d\s=<]*\s+TTL=/) ?? output.match(/\btime\s*[=<]\s*(\d+(?:[.,]\d+)?)/i);
  if (!match) return null;
  const latencyMs = Number.parseFloat(match[1].replace(",", "."));
  return Number.isFinite(latencyMs) ? Math.max(0, latencyMs) : null;
}
