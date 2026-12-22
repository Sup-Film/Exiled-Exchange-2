import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ITEM_BY_TRANSLATED, init, loadForLang } from "@/assets/data";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { useTradeData } from "@/web/background/TradeData";
import { Cache } from "@/web/price-check/trade/Cache";
import { adjustRateLimits } from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { setupTests } from "@specs/vitest.setup";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const reply = (max: number, window: number, used: number) =>
  new Headers({
    "x-rate-limit-rules": "Ip",
    "x-rate-limit-ip": `${max}:${window}:60`,
    "x-rate-limit-ip-state": `${used}:${window}:0`,
  });

describe("RateLimiter", () => {
  beforeEach(() => {
    setupTests();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("never grants more than max requests in any window, for several rules at once", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            max: fc.integer({ min: 1, max: 5 }),
            window: fc.integer({ min: 1, max: 8 }),
          }),
          { minLength: 1, maxLength: 3 },
        ),
        fc.array(fc.integer({ min: 0, max: 3000 }), {
          minLength: 1,
          maxLength: 20,
        }),
        async (rules, gaps) => {
          const limiters = rules.map((r) => new RateLimiter(r.max, r.window));
          const granted: number[] = [];
          for (const gap of gaps) {
            await vi.advanceTimersByTimeAsync(gap);
            RateLimiter.waitMulti(limiters).then(() => {
              granted.push(Date.now());
            });
          }
          await vi.advanceTimersByTimeAsync(400_000);

          expect(granted).toHaveLength(gaps.length);
          for (const { max, window } of rules) {
            for (let i = max; i < granted.length; i++) {
              expect(granted[i] - granted[i - max]).toBeGreaterThanOrEqual(
                window * 1000,
              );
            }
          }
        },
      ),
      { seed: 20, numRuns: 150 },
    );
  });

  it("counts every request the server reports, also those made in a browser", async () => {
    AppConfig<PriceCheckWidget>("price-check")!.apiLatencySeconds = 2;
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 30 }),
        fc.array(fc.nat({ max: 30 }), { minLength: 1, maxLength: 6 }),
        (max, reports) => {
          const limits = new Set<RateLimiter>();
          let highest = 0;
          for (const report of reports) {
            const used = Math.min(report, max);
            highest = Math.max(highest, used);
            adjustRateLimits(limits, reply(max, 10, used));
            expect([...limits].map((limit) => limit.stack.length)).toEqual([
              highest,
            ]);
          }
        },
      ),
      { seed: 22, numRuns: 300 },
    );
  });
});

describe("Cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns a value for its whole lifetime and never after it", async () => {
    await fc.assert(
      fc.property(
        fc.jsonValue(),
        fc.integer({ min: 1, max: 600 }),
        (key, ttl) => {
          const cache = new Cache();
          cache.set([key], "price", ttl);
          vi.advanceTimersByTime(ttl * 1000 - 1);
          expect(cache.get([key])).toBe("price");
          vi.advanceTimersByTime(1);
          expect(cache.get([key])).toBeUndefined();
        },
      ),
      { seed: 21, numRuns: 200 },
    );
  });
});

describe("overlapping loads", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    setupTests();
    await init("en");
    await flush();
  });

  it.fails(
    "COUNTEREXAMPLE: a replaced trade data download marks the newer one as done",
    async () => {
      const release = Promise.withResolvers<void>();
      vi.mocked(Host.proxy).mockImplementation(
        (_, request) =>
          new Promise((resolve, reject) => {
            request?.signal?.addEventListener("abort", () =>
              reject(new Error("aborted")),
            );
            release.promise.then(() =>
              resolve(new Response(JSON.stringify({ result: [] }))),
            );
          }),
      );
      const trade = useTradeData();
      const older = trade.load(true);
      const newer = trade.load(true);
      await older;
      const loadingWhileNewerRuns = trade.isLoading.value;
      release.resolve();
      await newer;
      expect(loadingWhileNewerRuns).toBe(true);
    },
  );

  it.fails(
    "COUNTEREXAMPLE: a slow older language switch replaces the newer language",
    async () => {
      const real = global.fetch;
      const slowGerman = Promise.withResolvers<void>();
      vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
        if (String(args[0]).includes("/de/")) await slowGerman.promise;
        return real(...args);
      });
      try {
        const german = loadForLang("de");
        await loadForLang("en");
        slowGerman.resolve();
        await german;
        expect(ITEM_BY_TRANSLATED("ITEM", "Chaos Orb")).toBeDefined();
      } finally {
        vi.stubGlobal("fetch", real);
      }
    },
  );
});
