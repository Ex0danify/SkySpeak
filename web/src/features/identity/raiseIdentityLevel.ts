import type { OffsetSearchRequest, OffsetSearchResult } from "@/features/identity/offsetSearch.js";

// Small enough that a cancel stops within a fraction of a second, large enough that messaging costs nothing.
const CHUNK = 1 << 17;
// After the first chunk, so an estimate shows early, then at most this often. Many workers finish hundreds of chunks a second.
const RATE_INTERVAL_MS = 1000;

export type SearchWorker = Pick<Worker, "postMessage" | "terminate" | "onmessage" | "onerror">;

export interface RaiseLevelOptions {
  signal?: AbortSignal;
  /** Hashes per second over all workers, after the first chunk and then about once a second. */
  onRate?: (perSecond: number) => void;
  workers?: number;
  createWorker?: () => SearchWorker;
}

function spawnWorker(): SearchWorker {
  return new Worker(new URL("./offsetSearch.worker.ts", import.meta.url), { type: "module" });
}

// One core stays free for the page.
function defaultWorkerCount(): number {
  return Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
}

/**
 * Raises identity material (`base64(d):offset`) to `level` on this device and returns the new material. Only the offset
 * changes, so the key and with it the UID stay. Workers search separate chunks and the first hit wins, any offset at the
 * level is valid. `publicKey` is the TeamSpeak form the gateway reports for the material.
 */
export function raiseIdentityLevel(
  material: string,
  publicKey: string,
  level: number,
  { signal, onRate, workers = defaultWorkerCount(), createWorker = spawnWorker }: RaiseLevelOptions = {},
): Promise<string> {
  if (signal?.aborted) return Promise.reject(signal.reason as Error);
  const colon = material.lastIndexOf(":");
  const key = material.slice(0, colon);
  let next = BigInt(material.slice(colon + 1));

  return new Promise((resolve, reject) => {
    const pool: SearchWorker[] = [];
    const startedAt = performance.now();
    let tried = 0;
    let reportedAt = Number.NEGATIVE_INFINITY;
    let settled = false;

    const settle = (finish: () => void): void => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      for (const worker of pool) worker.terminate();
      finish();
    };
    const onAbort = (): void => settle(() => reject(signal!.reason as Error));
    const assign = (worker: SearchWorker): void => {
      const request: OffsetSearchRequest = { publicKey, level, start: next.toString(), count: CHUNK };
      next += BigInt(CHUNK);
      worker.postMessage(request);
    };
    const onResult = (worker: SearchWorker, { offset }: OffsetSearchResult): void => {
      if (settled) return;
      if (offset !== null) {
        settle(() => resolve(`${key}:${offset}`));
        return;
      }
      tried += CHUNK;
      const now = performance.now();
      if (now > startedAt && now - reportedAt >= RATE_INTERVAL_MS) {
        reportedAt = now;
        onRate?.((tried * 1000) / (now - startedAt));
      }
      assign(worker);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      for (let index = 0; index < workers; index++) {
        const worker = createWorker();
        pool.push(worker);
        worker.onmessage = (event: MessageEvent<OffsetSearchResult>) => onResult(worker, event.data);
        worker.onerror = (event) => settle(() => reject(new Error(event.message || "identity level search failed")));
        assign(worker);
      }
    } catch (error) {
      settle(() => reject(error as Error));
    }
  });
}
