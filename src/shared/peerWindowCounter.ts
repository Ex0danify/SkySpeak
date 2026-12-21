interface PeerWindow {
  startedAt: number;
  hits: number;
}

/**
 * Counts hits per peer in a window that starts with the peer's first hit. The table of peers is bounded: when it is
 * full, the peer with the fewest hits goes, the oldest of them on a tie, so a peer at its limit outlives a flood of new peers.
 */
export class PeerWindowCounter {
  private readonly peers = new Map<string, PeerWindow>();

  constructor(
    private readonly windowMs: number,
    private readonly maxTrackedPeers: number,
  ) {}

  /** The hits of the peer in its current window, zero when it has none. */
  count(peer: string, now: number): number {
    return this.live(peer, now)?.hits ?? 0;
  }

  /** How long the peer's window has left, zero when it has none. */
  remainingMs(peer: string, now: number): number {
    const window = this.live(peer, now);
    return window ? this.windowMs - (now - window.startedAt) : 0;
  }

  /** Counts one hit, in a new window when the peer has none, and returns the hits of the window. */
  hit(peer: string, now: number): number {
    const window = this.live(peer, now);
    if (window) {
      window.hits += 1;
      return window.hits;
    }
    this.pruneExpired(now);
    this.makeRoom();
    this.peers.set(peer, { startedAt: now, hits: 1 });
    return 1;
  }

  reset(peer: string): void {
    this.peers.delete(peer);
  }

  private live(peer: string, now: number): PeerWindow | undefined {
    const window = this.peers.get(peer);
    if (window && now - window.startedAt >= this.windowMs) {
      this.peers.delete(peer);
      return undefined;
    }
    return window;
  }

  private makeRoom(): void {
    while (this.peers.size >= this.maxTrackedPeers) {
      const weakest = this.weakestPeer();
      if (weakest === undefined) break;
      this.peers.delete(weakest);
    }
  }

  private weakestPeer(): string | undefined {
    let weakest: string | undefined;
    let fewest = Infinity;
    for (const [peer, window] of this.peers) {
      if (window.hits < fewest) {
        weakest = peer;
        fewest = window.hits;
      }
    }
    return weakest;
  }

  private pruneExpired(now: number): void {
    for (const [peer, window] of this.peers) {
      if (now - window.startedAt >= this.windowMs) this.peers.delete(peer);
    }
  }
}
