import * as fc from "fast-check";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { init } from "@/assets/data";
import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import type { ItemFilters } from "@/web/price-check/filters/interfaces";
import type * as Trade from "@/web/price-check/trade/pathofexile-trade";
import { useBulkApi } from "@/web/price-check/trade/bulk-api";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import { setupTests } from "@specs/vitest.setup";

vi.mock("@/web/background/IPC", () => ({ Host: { proxy: vi.fn() } }));
vi.mock("@/web/price-check/trade/pathofexile-trade", async (original) => ({
  ...(await original<typeof Trade>()),
  createTradeRequest: (filters: unknown) => ({ filters }),
}));

const HOUR = 3_600_000;
const LATENCY = 100;

interface Rule {
  max: number;
  window: number;
  block: number;
}

/** One request policy of the trade site, with several rules at once. */
class Policy {
  hits: number[] = [];
  blockedUntil = 0;
  toldUntil = 0;
  sentAfterTold = 0;

  constructor(public rules: Rule[]) {}

  hit() {
    const now = Date.now();
    if (now < this.blockedUntil) return false;
    this.hits.push(now);
    const broken = this.rules.filter((rule) => this.used(rule) > rule.max);
    if (!broken.length) return true;
    this.blockedUntil =
      now + Math.max(...broken.map((rule) => rule.block)) * 1000;
    return false;
  }

  used(rule: Rule) {
    return this.hits.filter((at) => at > Date.now() - rule.window * 1000)
      .length;
  }

  headers() {
    const left = Math.ceil(Math.max(this.blockedUntil - Date.now(), 0) / 1000);
    return {
      "x-rate-limit-rules": "Ip",
      "x-rate-limit-ip": this.rules
        .map((rule) => `${rule.max}:${rule.window}:${rule.block}`)
        .join(","),
      "x-rate-limit-ip-state": this.rules
        .map((rule) => `${this.used(rule)}:${rule.window}:${left}`)
        .join(","),
      ...(left ? { "retry-after": String(left) } : {}),
    };
  }
}

const SEARCH_RULES = [
  { max: 5, window: 10, block: 60 },
  { max: 15, window: 60, block: 300 },
];
const FETCH_RULES = [
  { max: 12, window: 4, block: 60 },
  { max: 16, window: 12, block: 300 },
];

let search: Policy;
let fetch: Policy;
let sent: string[];
let listings = 1;
let league = 0;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function connect() {
  sent = [];
  vi.mocked(Host.proxy)
    .mockReset()
    .mockImplementation(async (url) => {
      const policy = String(url).includes("/fetch/") ? fetch : search;
      sent.push(String(url));
      if (Date.now() < policy.toldUntil) policy.sentAfterTold += 1;
      await delay(LATENCY / 2);
      const allowed = policy.hit();
      const headers = policy.headers();
      await delay(LATENCY / 2);
      if (!allowed) {
        policy.toldUntil = policy.blockedUntil;
        return new Response(
          JSON.stringify({ error: { code: 3, message: "Rate limited" } }),
          { status: 429, headers },
        );
      }
      const name = String(url).split("/").at(-1)!;
      const body =
        policy === search
          ? {
              id: name,
              total: listings,
              result: Array.from(
                { length: listings },
                (_, i) => `${name}-${i}`,
              ),
            }
          : {
              result: name
                .split("?")[0]
                .split(",")
                .map((id) => ({
                  id,
                  item: { w: 1, h: 1, icon: "", rarity: "Rare", sockets: [] },
                  listing: {
                    indexed: "2026-01-01T00:00:00Z",
                    // many listings of one seller, so the app wants more rows
                    account: { name: "seller", lastCharacterName: "char" },
                  },
                })),
            };
      return new Response(JSON.stringify(body), { headers });
    });
}

const item = {} as ParsedItem;
const newItem = () =>
  ({ trade: { league: `item${(league += 1)}` } }) as unknown as ItemFilters;

async function settle<T>(work: Promise<T>, within: number) {
  let done = false;
  work.then(() => (done = true));
  await vi.advanceTimersByTimeAsync(within);
  return done;
}

beforeAll(async () => {
  setupTests();
  AppConfig<PriceCheckWidget>("price-check")!.apiLatencySeconds = 2;
  await init("en");
});

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.now() + (league + 1) * HOUR });
  search = new Policy(SEARCH_RULES);
  fetch = new Policy(FETCH_RULES);
  listings = 1;
  connect();
});
afterEach(async () => {
  await vi.advanceTimersByTimeAsync(HOUR);
  vi.useRealTimers();
});

it("sends nothing once told about a block until it ends, whatever the player does", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.record({
          pause: fc.integer({ min: 0, max: 30_000 }),
          browserSearches: fc.integer({ min: 0, max: 8 }),
          browserFetches: fc.integer({ min: 0, max: 14 }),
          listings: fc.constantFrom(1, 11, 60),
        }),
        { minLength: 3, maxLength: 25 },
      ),
      async (steps) => {
        search = new Policy(SEARCH_RULES);
        fetch = new Policy(FETCH_RULES);
        const api = useTradeApi();
        for (const step of steps) {
          for (let i = 0; i < step.browserSearches; i++) search.hit();
          for (let i = 0; i < step.browserFetches; i++) fetch.hit();
          listings = step.listings;
          api.search(newItem(), [], item);
          await vi.advanceTimersByTimeAsync(step.pause);
        }
        await vi.advanceTimersByTimeAsync(HOUR);
        expect([search.sentAfterTold, fetch.sentAfterTold]).toEqual([0, 0]);
      },
    ),
    { seed: 31, numRuns: 60 },
  );
});

it("says how long the block lasts and searches again right after it", async () => {
  for (const left of [60, 120, 1800]) {
    search = new Policy([{ max: 5, window: 10, block: left }]);
    search.blockedUntil = Date.now() + left * 1000;
    connect();
    const api = useTradeApi();
    api.search(newItem(), [], item);
    await vi.advanceTimersByTimeAsync(LATENCY);
    expect(api.error.value).toBe(`Retry after ${left} seconds`);
    expect(sent).toHaveLength(1);

    await vi.advanceTimersByTimeAsync((left - 5) * 1000);
    api.search(newItem(), [], item);
    await vi.advanceTimersByTimeAsync(LATENCY);
    expect(api.error.value).toBe("Retry after 5 seconds");
    expect(sent).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(5000);
    api.search(newItem(), [], item);
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.error.value).toBeNull();
    expect(api.groupedResults.value).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(HOUR);
  }
});

it("does not spend a search while listings are blocked", async () => {
  fetch.blockedUntil = Date.now() + 60_000;
  const api = useTradeApi();
  api.search(newItem(), [], item);
  await vi.advanceTimersByTimeAsync(1000);
  expect(api.error.value).toMatch(/^Retry after \d+ seconds$/);
  sent = [];

  api.search(newItem(), [], item);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(sent).toEqual([]);
  expect(api.error.value).toMatch(/^Retry after \d+ seconds$/);
});

it("keeps the prices it has when there is no room for more", async () => {
  fetch = new Policy([{ max: 2, window: 300, block: 1800 }]);
  listings = 60;
  const api = useTradeApi();
  expect(await settle(api.search(newItem(), [], item), 15_000)).toBe(true);
  expect(api.error.value).toBeNull();
  expect(api.groupedResults.value).toHaveLength(1);
  expect(api.groupedResults.value[0].listedTimes).toBe(20);

  sent = [];
  await vi.advanceTimersByTimeAsync(HOUR);
  expect(sent).toEqual([]);
});

it("drops waiting listing requests of the previous item", async () => {
  fetch = new Policy([{ max: 3, window: 5, block: 60 }]);
  listings = 60;
  const api = useTradeApi();
  api.search(newItem(), [], item);
  await vi.advanceTimersByTimeAsync(1000);
  const old = `item${league}-`;
  expect(sent.filter((url) => url.includes(old)).length).toBeGreaterThan(0);

  sent = [];
  listings = 1;
  api.search(newItem(), [], item);
  await vi.advanceTimersByTimeAsync(HOUR);
  expect(sent.filter((url) => url.includes(old))).toEqual([]);
});

it("stops currency checks for the whole block too", async () => {
  const until = Date.now() + 120_000;
  vi.mocked(Host.proxy)
    .mockReset()
    .mockImplementation(async () => {
      const left = Math.ceil((until - Date.now()) / 1000);
      return new Response("", {
        status: 429,
        headers: { "retry-after": String(left) },
      });
    });
  const orb = { info: { refName: "Regal Orb", tradeTag: "regal" } };
  const filters = { trade: { league: "Standard", listingType: "online" } };
  const api = useBulkApi();
  const check = async () => {
    await api.search(
      orb as unknown as ParsedItem,
      filters as unknown as ItemFilters,
    );
    return api.error.value;
  };
  expect(await check()).toBe("Retry after 120 seconds");
  await vi.advanceTimersByTimeAsync(100_000);
  expect(await check()).toBe("Retry after 20 seconds");
  expect(Host.proxy).toHaveBeenCalledTimes(1);
});
