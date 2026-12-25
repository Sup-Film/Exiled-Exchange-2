import { shallowReactive, shallowRef } from "vue";

export class RateLimiter {
  stack = shallowReactive<ResourceHandle[]>([]);
  queue = shallowRef(0);

  constructor(
    public max: number,
    public window: number,
  ) {}

  /** Counts one request, also when the limit is already reached. */
  borrow() {
    const handle = new ResourceHandle(this.window * 1000, () => {
      const idx = this.stack.indexOf(handle);
      if (idx !== -1) {
        this.stack.splice(idx, 1);
      }
    });
    this.stack.push(handle);
  }

  private async released(): Promise<void> {
    this.queue.value++;
    await this.stack[0].promise;
    this.queue.value--;
  }

  /**
   * Borrows from all limiters once none of them is full.
   * @param check runs before every wait and before borrowing, throws to give up
   */
  static async waitMulti(
    limiters: Iterable<RateLimiter>,
    check?: () => void,
  ): Promise<void> {
    for (;;) {
      check?.();
      const full = Array.from(limiters).find((rl) => rl.isFullyUtilized);
      if (!full) break;
      await full.released();
    }
    for (const rl of limiters) rl.borrow();
  }

  static estimateTime(count: number, limiters: Iterable<RateLimiter>): number {
    // NOTE: Cannot handle existing queue in simulation, because
    //       entries in queue can depend on other limiters in `waitMulti` call.
    //       It means that time returned by `estimateTime` will be increased
    //       multiple times between calls until queue is cleared.

    let simulation: Array<{ max: number; window: number; stack: number[] }>;
    {
      const now = Date.now();
      simulation = Array.from(limiters).map((l) => ({
        max: l.max,
        window: l.window,
        stack: l.stack
          .map((entry) => entry.releasedAt - now)
          .sort((a, b) => a - b),
      }));
    }

    let total = 0;
    while (count--) {
      while (simulation.some((limit) => limit.stack.length >= limit.max)) {
        const waitTime = simulation.reduce(
          (ms, limit) =>
            limit.stack.length >= limit.max
              ? Math.max(limit.stack[0] - total, ms)
              : ms,
          0,
        );

        total += waitTime;

        for (const limit of simulation) {
          limit.stack = limit.stack.filter((time) => time > total);
        }
      }

      for (const limit of simulation) {
        limit.stack.push(total + limit.window * 1000);
      }
    }

    return total;
  }

  isEqualLimit(other: { max: number; window: number }) {
    return this.max === other.max && this.window === other.window;
  }

  get isFullyUtilized() {
    return !this.available;
  }

  get available() {
    return Math.max(this.max - this.stack.length, 0);
  }

  destroy() {
    // whoever waits for this limiter checks the new ones instead
    if (this.queue.value) this.stack[0].release();
  }

  toString() {
    return `RateLimiter<max=${this.max}:window=${this.window}>: (stack=${this.stack.length},queue=${this.queue.value})`;
  }
}

class ResourceHandle {
  public borrowedAt: number;
  public releasedAt: number;
  public promise: Promise<void>;

  private _tmid!: ReturnType<typeof setTimeout>;
  private _cb: () => void;
  private _resolve!: () => void;

  constructor(millis: number, cb: () => void) {
    this.borrowedAt = Date.now();
    this.releasedAt = this.borrowedAt + millis;
    this._cb = cb;
    this.promise = new Promise((resolve) => {
      this._resolve = resolve;

      this._tmid = setTimeout(() => {
        this._cb();
        this._resolve();
      }, millis);
    });
  }

  public release() {
    clearTimeout(this._tmid);
    this._cb();
    this._resolve();
  }
}
