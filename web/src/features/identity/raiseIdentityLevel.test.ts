import { describe, expect, it, vi } from "vitest";
import { findLevelOffset, type OffsetSearchRequest } from "@/features/identity/offsetSearch";
import { raiseIdentityLevel, type SearchWorker } from "@/features/identity/raiseIdentityLevel";

/** Runs each chunk with the real search, one task later, like a worker would. */
class FakeWorker {
  onmessage: SearchWorker["onmessage"] = null;
  onerror: SearchWorker["onerror"] = null;
  readonly requests: OffsetSearchRequest[] = [];
  terminated = false;

  constructor(private readonly answer: (request: OffsetSearchRequest) => string | null = findLevelOffset) {}

  postMessage(request: OffsetSearchRequest): void {
    this.requests.push(request);
    setTimeout(() => {
      if (this.terminated) return;
      const data = { offset: this.answer(request) };
      this.onmessage?.call(this as unknown as Worker, new MessageEvent("message", { data }));
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

function pool(answer?: (request: OffsetSearchRequest) => string | null) {
  const workers: FakeWorker[] = [];
  const createWorker = () => {
    const worker = new FakeWorker(answer);
    workers.push(worker);
    return worker as unknown as SearchWorker;
  };
  return { workers, createWorker };
}

describe("raiseIdentityLevel", () => {
  it("keeps the key, replaces only the offset and stops every worker", async () => {
    const { workers, createWorker } = pool();
    const raised = await raiseIdentityLevel("c2VjcmV0:7", "omega", 6, { workers: 3, createWorker });
    const [key, offset] = raised.split(":");
    expect(key).toBe("c2VjcmV0");
    expect(BigInt(offset)).toBeGreaterThanOrEqual(7n);
    expect(findLevelOffset({ publicKey: "omega", level: 6, start: offset, count: 1 })).toBe(offset);
    expect(workers.every((worker) => worker.terminated)).toBe(true);
  });

  it("hands each worker its own chunk from the current offset on and reports the speed", async () => {
    let chunks = 0;
    // Nothing in the first four chunks, then a hit.
    const { workers, createWorker } = pool((request) => (++chunks > 4 ? request.start : null));
    const onRate = vi.fn();
    const raised = await raiseIdentityLevel("key:100", "omega", 30, { workers: 2, createWorker, onRate });
    const starts = workers.flatMap((worker) => worker.requests.map((request) => BigInt(request.start)));
    expect(new Set(starts).size).toBe(starts.length);
    expect(starts).toContain(100n);
    expect(starts).toContain(BigInt(raised.split(":")[1]));
    // Once for the first chunk, the rest come within the same second.
    expect(onRate).toHaveBeenCalledTimes(1);
    expect(onRate.mock.calls[0][0]).toBeGreaterThan(0);
  });

  it("stops the workers and rejects with the reason on abort", async () => {
    const { workers, createWorker } = pool(() => null);
    const controller = new AbortController();
    const search = raiseIdentityLevel("key:0", "omega", 40, { workers: 2, createWorker, signal: controller.signal });
    controller.abort(new Error("closed"));
    await expect(search).rejects.toThrow("closed");
    expect(workers.every((worker) => worker.terminated)).toBe(true);
  });

  it("starts no worker for an already aborted search", async () => {
    const { workers, createWorker } = pool();
    await expect(raiseIdentityLevel("key:0", "omega", 4, { createWorker, signal: AbortSignal.abort(new Error("gone")) })).rejects.toThrow(
      "gone",
    );
    expect(workers).toHaveLength(0);
  });

  it("rejects when a worker fails or cannot start", async () => {
    const { workers, createWorker } = pool(() => null);
    const search = raiseIdentityLevel("key:0", "omega", 40, { workers: 1, createWorker });
    workers[0].onerror?.call(workers[0] as unknown as Worker, new ErrorEvent("error", { message: "boom" }));
    await expect(search).rejects.toThrow("boom");
    expect(workers[0].terminated).toBe(true);

    const refused = () => {
      throw new Error("blocked by policy");
    };
    await expect(raiseIdentityLevel("key:0", "omega", 4, { workers: 1, createWorker: refused })).rejects.toThrow("blocked by policy");
  });
});
