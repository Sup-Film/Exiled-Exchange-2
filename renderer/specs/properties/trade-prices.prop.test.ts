import * as fc from "fast-check";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { computed, nextTick, shallowRef } from "vue";
import { init } from "@/assets/data";
import { requestResults } from "@/web/price-check/trade/pathofexile-trade";
import { displayRounding, usePoeninja } from "@/web/background/Prices";
import { Host } from "@/web/background/IPC";
import type * as TradeCommon from "@/web/price-check/trade/common";
import { AppConfig } from "@/web/Config";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { setupTests } from "@specs/vitest.setup";

vi.mock("@/web/background/IPC", () => ({ Host: { proxy: vi.fn() } }));
vi.mock("@/web/price-check/trade/common", async (importOriginal) => ({
  ...(await importOriginal<typeof TradeCommon>()),
  getTradeEndpoint: () => "https://trade.test",
}));
vi.mock("@/web/background/Leagues", () => ({ useLeagues: () => league }));

const selectedId = shallowRef("league-0");
const league = {
  selectedId,
  selected: computed(() => ({
    id: selectedId.value,
    isPopular: true,
    realm: "pc-ggg",
  })),
};

const RUN = { seed: 20261222, numRuns: 25 };

/** how much one unit is worth in divines, as poe.ninja lists it */
const PRICED = {
  alch: { name: "Orb of Alchemy", divines: 0.00125 },
  exalted: { name: "Exalted Orb", divines: 0.004 },
  chaos: { name: "Chaos Orb", divines: 0.05 },
  divine: { name: "Divine Orb", divines: 1 },
} as const;

interface Rates {
  exalted: number;
  chaos: number;
}

function overview(rates: Rates) {
  const lines = Object.values(PRICED).map((p) =>
    JSON.stringify({
      name: p.name,
      primaryValue: p.divines,
      detailsId: "x",
      sparkline: { totalChange: 0, data: [] },
    }),
  );
  const core = JSON.stringify({
    rates,
    primary: "divine",
    secondary: "chaos",
  });
  return `{"core":${core},"itemOverviews":[{"type":"Currency","lines":[${lines.join(",")}]}]}`;
}

let loads = 0;

/** prices as loaded for a league with these exchange rates */
async function loadPrices(rates: Rates, preferred: "exalted" | "chaos") {
  AppConfig<PriceCheckWidget>("price-check")!.coreCurrency = preferred;
  vi.mocked(Host.proxy)
    .mockReset()
    .mockImplementation(async (url) => {
      if (String(url).endsWith("item-drop.json")) return new Response("[]");
      if (String(url).endsWith("namespaceMap.json"))
        return new Response(
          JSON.stringify({
            schemaVersion: 1,
            map: [{ ns: "ITEM", cx: true, url: "c", type: "Currency" }],
          }),
        );
      return new Response(overview(rates));
    });
  const prices = usePoeninja();
  selectedId.value = `league-${(loads += 1)}`;
  await nextTick();
  await vi.waitFor(() => expect(prices.xchgRate.value).toBeDefined(), {
    interval: 1,
  });
}

let fetched = 0;

async function listed(amount: number, currency: string) {
  const id = `price-${(fetched += 1)}`;
  vi.mocked(Host.proxy).mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          result: [
            {
              id,
              item: { w: 1, h: 1, icon: "", sockets: [] },
              listing: {
                indexed: "2026-01-01T00:00:00Z",
                price: { amount, currency, type: "~price" },
                account: { name: "s", lastCharacterName: "c" },
              },
            },
          ],
        }),
        {
          headers: {
            "x-rate-limit-rules": "account",
            "x-rate-limit-account": "100000:1:60",
            "x-rate-limit-account-state": "0:1:0",
          },
        },
      ),
  );
  const [result] = await requestResults("q", [id], { accountName: "me" });
  return result;
}

/** the number a rounded price string stands for */
function shown(price: string) {
  return Number(price.replace(/\u200A/g, ""));
}

/** the normalized price is the listed one converted, within display rounding */
async function expectConverted(
  rates: Rates,
  amount: number,
  currency: keyof typeof PRICED,
) {
  const result = await listed(amount, currency);
  const divines = PRICED[currency].divines * amount;
  const unit = result.normalizedPriceCurrency!.id;
  const value = shown(result.normalizedPrice!);
  const exact = unit === "div" ? divines : divines * rates[unit];
  // within 6% of one divine the price reads as exactly "1 div"
  const slack = unit === "div" && value === 1 ? 0.06 : exact < 10 ? 0.05 : 0.5;
  expect(Math.abs(value - exact)).toBeLessThanOrEqual(slack + 1e-9);
  return { unit, divines };
}

beforeAll(async () => {
  setupTests();
  AppConfig<PriceCheckWidget>("price-check")!.apiLatencySeconds = 2;
  await init("en");
});

const arbRates = fc.record({
  exalted: fc.integer({ min: 50, max: 3000 }),
  chaos: fc.integer({ min: 5, max: 100 }),
});
const arbCurrency = fc.constantFrom(
  ...(Object.keys(PRICED) as Array<keyof typeof PRICED>),
);

describe("normalized listing price", () => {
  it("states the listed value in the named currency, divines from about one divine up", async () => {
    await fc.assert(
      fc.asyncProperty(
        arbRates,
        fc.constantFrom("exalted" as const, "chaos" as const),
        fc.array(fc.tuple(fc.integer({ min: 1, max: 5000 }), arbCurrency), {
          minLength: 1,
          maxLength: 6,
        }),
        async (rates, preferred, listings) => {
          await loadPrices(rates, preferred);
          for (const [amount, currency] of listings) {
            const { unit, divines } = await expectConverted(
              rates,
              amount,
              currency,
            );
            // the switch to divines happens at 0.94 of one
            expect(unit).toBe(
              divines * rates[preferred] > rates[preferred] * 0.94
                ? "div"
                : preferred,
            );
          }
        },
      ),
      RUN,
    );
  });

  it("gives no price for a currency poe.ninja does not list", async () => {
    await loadPrices({ exalted: 300, chaos: 20 }, "exalted");
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5000 }),
        fc.constantFrom("aug", "regal", "vaal", "annul", "not-a-currency"),
        async (amount, currency) => {
          const result = await listed(amount, currency);
          expect(result.normalizedPrice).toBeUndefined();
          expect(result.priceAmount).toBe(amount);
        },
      ),
      RUN,
    );
  });

  it.fails(
    "COUNTEREXAMPLE: with chaos preferred and 4 chaos a divine, an exalted value is labelled chaos",
    async () => {
      const rates = { exalted: 300, chaos: 4 };
      await loadPrices(rates, "chaos");
      // half a divine is 2 chaos; the store falls back to the exalted rate
      await expectConverted(rates, 125, "exalted");
    },
  );
});

describe("price rounding", () => {
  it("never strays further than the last digit it shows", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.001, max: 1e7, noNaN: true }),
        fc.boolean(),
        (value, truncate) => {
          const text = displayRounding(value, false, truncate).replace(
            /\u200A/g,
            "",
          );
          const suffix = /[kmbt]$/.exec(text)?.[0] ?? "";
          const scale = { "": 1, "k": 1e3, "m": 1e6, "b": 1e9, "t": 1e12 }[
            suffix
          ]!;
          const step = suffix ? scale / 10 : value < 10 ? 0.1 : 1;
          expect(
            Math.abs(parseFloat(text) * scale - value),
          ).toBeLessThanOrEqual(step / 2 + value * 1e-12);
        },
      ),
      { seed: 20261222, numRuns: 500 },
    );
  });

  it("writes a value under one as one over its inverse", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.001, max: 0.9, noNaN: true }), (value) => {
        const [one, over] = displayRounding(value, true)
          .replace(/\u200A/g, "")
          .split("/")
          .map(Number);
        expect(one).toBe(1);
        const step = 1 / value < 10 ? 0.1 : 1;
        expect(Math.abs(over - 1 / value)).toBeLessThanOrEqual(step / 2 + 1e-9);
      }),
      { seed: 20261222, numRuns: 500 },
    );
  });
});
