import { PeerWindowCounter } from "../../shared/peerWindowCounter.js";

const WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILURES = 5;

export class AdminLoginRateLimiter {
  private readonly failures: PeerWindowCounter;

  constructor(maxTrackedPeers = 1024) {
    this.failures = new PeerWindowCounter(WINDOW_MS, maxTrackedPeers);
  }

  retryAfterMs(peer: string, now = Date.now()): number {
    if (this.failures.count(peer, now) < MAX_FAILURES) return 0;
    return this.failures.remainingMs(peer, now);
  }

  recordFailure(peer: string, now = Date.now()): number {
    const failures = this.failures.hit(peer, now);
    return Math.min(2000, 250 * 2 ** Math.min(3, failures - 1));
  }

  recordSuccess(peer: string): void {
    this.failures.reset(peer);
  }
}

export function waitFor(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
