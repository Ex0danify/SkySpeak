/** When one audio flow first and last moved, and its longest pause. */
export class FlowTimes {
  firstAt: number | null = null;
  lastAt: number | null = null;
  maxGapMs = 0;
  private lastTick: number | null = null;

  /** `tick` measures the pause. Pass a monotonic reading where a wall clock jump would distort it. */
  touch(at: number, tick = at): void {
    if (this.lastTick !== null) this.maxGapMs = Math.max(this.maxGapMs, Math.round(tick - this.lastTick));
    this.lastTick = tick;
    this.firstAt ??= at;
    this.lastAt = at;
  }
}
