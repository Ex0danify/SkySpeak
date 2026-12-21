import { PeerWindowCounter } from "../../shared/peerWindowCounter.js";

const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 30;

/** What the join and identity routes ask of a per-peer limit, so a test can swap it. */
export interface JoinRateLimit {
  allow(peer: string): boolean;
}

/** Bounds opaque join-ticket creation so one peer cannot fill the in-memory store. */
export class JoinRateLimiter implements JoinRateLimit {
  private readonly requests: PeerWindowCounter;

  constructor(maxTrackedPeers = 2048) {
    this.requests = new PeerWindowCounter(WINDOW_MS, maxTrackedPeers);
  }

  allow(peer: string, now = Date.now()): boolean {
    if (this.requests.count(peer, now) >= MAX_REQUESTS) return false;
    this.requests.hit(peer, now);
    return true;
  }
}
