import * as fc from "fast-check";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { init, ITEMS_ITERATOR } from "@/assets/data";
import { execBulkSearch } from "@/web/price-check/trade/pathofexile-bulk";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import { Host } from "@/web/background/IPC";
import type * as TradeCommon from "@/web/price-check/trade/common";
import { AppConfig } from "@/web/Config";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { setupTests } from "@specs/vitest.setup";
import {
  BASES,
  itemText,
  PRESET_OPTIONS,
  priceCheck,
  requestFor,
} from "./arb-trade";

vi.mock("@/web/background/IPC", () => ({ Host: { proxy: vi.fn() } }));
// the shared config mock has no trade host
vi.mock("@/web/price-check/trade/common", async (importOriginal) => ({
  ...(await importOriginal<typeof TradeCommon>()),
  getTradeEndpoint: () => "https://trade.test",
}));

const RUN = { seed: 20261222, numRuns: 60 };

const HEADERS = {
  "x-rate-limit-rules": "account",
  "x-rate-limit-account": "100000:1:60",
  "x-rate-limit-account-state": "0:1:0",
};
const reply = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: HEADERS });

beforeAll(async () => {
  setupTests();
  AppConfig<PriceCheckWidget>("price-check")!.apiLatencySeconds = 2;
  await init("en");
});

let run = 0;

interface Listed {
  seller: string;
  amount: number;
  stack?: number;
}

/** runs one search against a site holding `listed`, of `total` matches */
async function searchSite(listed: Listed[], total: number) {
  run += 1;
  const ids = listed.map((_, i) => `r${run}-${i}`);
  const fetchedIds: string[][] = [];
  vi.mocked(Host.proxy)
    .mockReset()
    .mockImplementation(async (url) => {
      const fetch = String(url).match(/\/fetch\/(.*)\?query=/);
      if (!fetch) return reply({ id: "q", result: ids, total });
      const wanted = fetch[1].split(",");
      fetchedIds.push(wanted);
      return reply({
        result: wanted.map((id) => {
          const l = listed[ids.indexOf(id)];
          return {
            id,
            item: { w: 1, h: 1, icon: "", sockets: [], stackSize: l.stack },
            listing: {
              indexed: "2026-01-01T00:00:00Z",
              price: { amount: l.amount, currency: "exalted", type: "~price" },
              account: { name: l.seller, lastCharacterName: "c" },
            },
          };
        }),
      });
    });

  const { item, preset } = priceCheck(
    itemText({ ...BASES.ring, rarity: "Magic", itemLevel: 80 }),
  );
  preset.filters.trade.league = `league-${run}`;
  const api = useTradeApi();
  await api.search(preset.filters, preset.stats, item);
  expect(api.error.value).toBeNull();
  return { ids, fetchedIds, grouped: api.groupedResults.value };
}

const arbListed = (maxLength: number, stacked: boolean) =>
  fc.array(
    fc.record({
      seller: fc.constantFrom("a", "b", "c", "d", "e"),
      amount: fc.integer({ min: 1, max: 3 }),
      stack: stacked ? fc.integer({ min: 1, max: 20 }) : fc.constant(undefined),
    }),
    { maxLength },
  );

describe("search results", () => {
  it("are fetched in order, without repeats, at most 100 and never past the list", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          arbListed(30, false),
          fc
            .integer({ min: 0, max: 130 })
            .map((n) =>
              Array.from({ length: n }, () => ({ seller: "a", amount: 1 })),
            ),
        ),
        fc.nat(5000),
        async (listed, unlisted) => {
          const { ids, fetchedIds } = await searchSite(
            listed,
            listed.length + unlisted,
          );
          for (const batch of fetchedIds) {
            expect(batch.length).toBeGreaterThan(0);
            expect(batch.length).toBeLessThanOrEqual(10);
          }
          const all = fetchedIds.flat();
          expect(all).toEqual(ids.slice(0, all.length));
          expect(all.length).toBeGreaterThanOrEqual(Math.min(20, ids.length));
          expect(all.length).toBeLessThanOrEqual(100);
        },
      ),
      RUN,
    );
  });

  it("are grouped without losing or moving a listing between sellers", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.boolean().chain((stacked) => arbListed(20, stacked)),
        async (listed) => {
          const { grouped } = await searchSite(listed, listed.length);
          const perSeller = (rows: Array<[string, number]>) => {
            const sums: Record<string, number> = {};
            for (const [seller, n] of rows) {
              sums[seller] = (sums[seller] ?? 0) + n;
            }
            return sums;
          };
          expect(
            perSeller(
              grouped.map((g) => [g.accountName, g.stackSize ?? g.listedTimes]),
            ),
          ).toEqual(perSeller(listed.map((l) => [l.seller, l.stack ?? 1])));
        },
      ),
      RUN,
    );
  });
});

function currencyText(refName: string, stack?: number) {
  return [
    "Item Class: Stackable Currency",
    "Rarity: Currency",
    refName,
    ...(stack ? ["--------", `Stack Size: ${stack}/5000`] : []),
    "--------",
    "Does a thing",
  ].join("\n");
}

describe("currency exchange", () => {
  it("searches a gem that carries a trade tag as currency, not by gem level", async () => {
    const gems = Array.from(ITEMS_ITERATOR('"Support Skill Gem"')).filter(
      (i) => i.namespace === "GEM",
    );
    await fc.assert(
      fc.property(fc.constantFrom(...gems), (gem) => {
        const { item } = priceCheck(
          [
            "Item Class: Support Gems",
            "Rarity: Gem",
            gem.refName,
            "--------",
            "Does a thing",
          ].join("\n"),
        );
        // no shipped gem has a tag today (Uruk's Smelting had one in the report)
        item.info = { ...item.info, tradeTag: "tagged-gem" };
        const { presets } = createPresets(item, PRESET_OPTIONS);
        const { query } = requestFor(presets[0], item);
        expect(query.type).toBe(gem.refName);
        expect(presets[0].filters.stackSize).toBeDefined();
        expect(query.filters.misc_filters?.filters.gem_level).toBeUndefined();
      }),
      RUN,
    );
  });

  it("asks for the item's trade tag, the stock wanted and shows offers cheapest first", async () => {
    const arbOffer = fc.record({
      currency: fc.constantFrom("divine", "exalted", "chaos"),
      pay: fc.integer({ min: 1, max: 1000 }),
      get: fc.integer({ min: 1, max: 100 }),
    });
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 500 }),
        fc.boolean(),
        fc.array(arbOffer, { maxLength: 30 }),
        async (stack, useStock, offers) => {
          run += 1;
          vi.mocked(Host.proxy)
            .mockReset()
            .mockImplementation(async () =>
              reply({
                id: "q",
                total: offers.length,
                result: Object.fromEntries(
                  offers.map((o, i) => [
                    `o${i}`,
                    {
                      id: `o${i}`,
                      listing: {
                        indexed: "2026-01-01T00:00:00Z",
                        account: { name: "s", lastCharacterName: "c" },
                        offers: [
                          {
                            exchange: { currency: o.currency, amount: o.pay },
                            item: { amount: o.get, stock: o.get },
                          },
                        ],
                      },
                    },
                  ]),
                ),
              }),
            );
          const { item, preset } = priceCheck(
            currencyText("Orb of Alchemy", stack),
            { activateStockFilter: useStock },
          );
          preset.filters.trade.league = `bulk-${run}`;
          const have = ["divine", "exalted", "chaos"];
          const found = await execBulkSearch(item, preset.filters, have, {
            accountName: "me",
          });

          const sent = JSON.parse(
            String(vi.mocked(Host.proxy).mock.calls[0][1]!.body),
          );
          expect(sent.query.want).toEqual([item.info.tradeTag]);
          expect(sent.query.have).toEqual(have);
          expect(sent.query.minimum).toBe(useStock ? stack : undefined);

          have.forEach((currency, i) => {
            const prices = offers
              .filter((o) => o.currency === currency)
              .map((o) => o.pay / o.get)
              .sort((a, b) => a - b);
            expect(
              found[i]!.listed.map((l) => l.exchangeAmount / l.itemAmount),
            ).toEqual(prices.slice(0, 8));
          });
        },
      ),
      RUN,
    );
  });
});
