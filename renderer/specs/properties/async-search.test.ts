import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedItem } from "@/parser";
import type { ItemFilters } from "@/web/price-check/filters/interfaces";
import {
  execBulkSearch,
  type BulkSearch,
} from "@/web/price-check/trade/pathofexile-bulk";
import { useBulkApi } from "@/web/price-check/trade/bulk-api";
import {
  requestResults,
  requestTradeResultList,
  type PricingResult,
  type SearchResult,
} from "@/web/price-check/trade/pathofexile-trade";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import { setupTests } from "@specs/vitest.setup";

vi.mock("@/web/price-check/trade/pathofexile-trade", () => ({
  createTradeRequest: vi.fn((filters: unknown) => filters),
  requestTradeResultList: vi.fn(),
  requestResults: vi.fn(),
}));
vi.mock("@/web/price-check/trade/pathofexile-bulk", () => ({
  execBulkSearch: vi.fn(),
}));

type Outcome = "ok" | "fail";
type Step = { search: "old" | "new"; stage: "list" | "rows" };

const filtersFor = (league: string) =>
  ({ trade: { league } }) as unknown as ItemFilters;
const item = { info: { refName: "Regal Orb" } } as unknown as ParsedItem;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function interleavings<T>(a: T[], b: T[]): T[][] {
  if (!a.length) return [b];
  if (!b.length) return [a];
  return [
    ...interleavings(a.slice(1), b).map((rest) => [a[0], ...rest]),
    ...interleavings(a, b.slice(1)).map((rest) => [b[0], ...rest]),
  ];
}

const ORDERS = interleavings<Step>(
  [
    { search: "old", stage: "list" },
    { search: "old", stage: "rows" },
  ],
  [
    { search: "new", stage: "list" },
    { search: "new", stage: "rows" },
  ],
);

async function overlapTradeSearches(
  order: Step[],
  outcomes: Record<Step["search"], Record<Step["stage"], Outcome>>,
) {
  const pending = new Map<string, PromiseWithResolvers<unknown>>();
  const wait = (key: string) => {
    const deferred = Promise.withResolvers<unknown>();
    pending.set(key, deferred);
    return deferred.promise;
  };
  vi.mocked(requestTradeResultList).mockImplementation(
    (_, league) => wait(`${league}:list`) as Promise<SearchResult>,
  );
  vi.mocked(requestResults).mockImplementation(
    (id) => wait(`${id}:rows`) as Promise<PricingResult[]>,
  );

  const api = useTradeApi();
  const searches = [
    api.search(filtersFor("old"), [], item),
    api.search(filtersFor("new"), [], item),
  ];
  for (const { search, stage } of order) {
    const deferred = pending.get(`${search}:${stage}`);
    if (!deferred) continue;
    if (outcomes[search][stage] === "fail") {
      deferred.reject(new Error(`${search} failed`));
    } else if (stage === "list") {
      deferred.resolve({ id: search, result: ["row"], total: 1 });
    } else {
      deferred.resolve([{ id: search, accountName: search }]);
    }
    await flush();
  }
  await Promise.all(searches);
  return {
    error: api.error.value,
    shown: api.groupedResults.value.map((row) => row.id),
    searchId: api.searchResult.value?.id ?? null,
  };
}

const ALL_OK = { list: "ok", rows: "ok" } as const;

describe("two overlapping trade searches", () => {
  beforeEach(() => setupTests());

  it("shows only the newer search in every completion order", async () => {
    expect(ORDERS).toHaveLength(6);
    for (const order of ORDERS) {
      expect(
        await overlapTradeSearches(order, { old: ALL_OK, new: ALL_OK }),
      ).toEqual({ error: null, shown: ["new"], searchId: "new" });
    }
  });

  it("reports a failure of the newer search in every completion order", async () => {
    for (const order of ORDERS) {
      for (const failing of ["list", "rows"] as const) {
        const result = await overlapTradeSearches(order, {
          old: ALL_OK,
          new: { ...ALL_OK, [failing]: "fail" },
        });
        expect(result.error).toBe("new failed");
        expect(result.shown).toEqual([]);
      }
    }
  });

  it("keeps the prices of the newer search when the older one fails", async () => {
    for (const order of ORDERS) {
      for (const failing of ["list", "rows"] as const) {
        const result = await overlapTradeSearches(order, {
          old: { ...ALL_OK, [failing]: "fail" },
          new: ALL_OK,
        });
        expect(result).toEqual({
          error: null,
          shown: ["new"],
          searchId: "new",
        });
      }
    }
  });

  it("keeps the prices of the newer search when the older one fails last", async () => {
    const result = await overlapTradeSearches(
      [
        { search: "new", stage: "list" },
        { search: "new", stage: "rows" },
        { search: "old", stage: "list" },
      ],
      { old: { list: "fail", rows: "ok" }, new: ALL_OK },
    );
    expect(result.shown).toEqual(["new"]);
    expect(result.error).toBeNull();
  });
});

describe("two overlapping bulk searches", () => {
  const bulk = (queryId: string): BulkSearch[] =>
    ["divine", "exalted", "chaos"].map((haveTag) => ({
      queryId,
      haveTag,
      total: 1,
      listed: [],
    }));

  async function overlap(first: "old" | "new", oldOutcome: Outcome) {
    const old = Promise.withResolvers<BulkSearch[]>();
    const newer = Promise.withResolvers<BulkSearch[]>();
    vi.mocked(execBulkSearch)
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(newer.promise);
    const api = useBulkApi();
    const searches = [
      api.search(item, filtersFor("old")),
      api.search(item, filtersFor("new")),
    ];
    const settle = {
      old: () =>
        oldOutcome === "ok"
          ? old.resolve(bulk("old"))
          : old.reject(new Error("old failed")),
      new: () => newer.resolve(bulk("new")),
    };
    settle[first]();
    await flush();
    settle[first === "old" ? "new" : "old"]();
    await Promise.all(searches);
    return {
      error: api.error.value,
      shown: api.result.value?.xchgStable.listed.value?.queryId,
    };
  }

  beforeEach(() => setupTests());

  it.each(["old", "new"] as const)(
    "shows only the newer search when the %s one finishes first",
    async (first) => {
      expect(await overlap(first, "ok")).toEqual({ error: null, shown: "new" });
    },
  );

  it.each(["old", "new"] as const)(
    "keeps the newer result when the older search fails and the %s one ends first",
    async (first) => {
      expect(await overlap(first, "fail")).toEqual({
        error: null,
        shown: "new",
      });
    },
  );

  it.each(["ok", "fail"] as const)(
    "is not touched by a late extra currency of the older search (%s)",
    async (outcome) => {
      const late = Promise.withResolvers<BulkSearch[]>();
      vi.mocked(execBulkSearch)
        .mockResolvedValueOnce(bulk("old").slice(0, 1))
        .mockReturnValueOnce(late.promise)
        .mockResolvedValueOnce(bulk("new"));
      const api = useBulkApi();
      await api.search(item, filtersFor("old"));
      expect(api.result.value!.xchgExalted.listedLazy.value).toEqual([]);
      await api.search(item, filtersFor("new"));

      if (outcome === "ok") late.resolve(bulk("old").slice(1, 2));
      else late.reject(new Error("old failed"));
      await flush();

      expect(api.error.value).toBeNull();
      expect(api.result.value!.xchgStable.listed.value).toMatchObject({
        queryId: "new",
        total: 1,
      });
    },
  );
});
