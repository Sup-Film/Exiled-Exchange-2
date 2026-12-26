import { describe, expect, it } from "vitest";
import { summarizePrices } from "@/web/price-check/trade/price-summary";

const RATES: Record<string, number> = { divine: 200, exalted: 1, chaos: 20 };
const rateOf = (currency: string) => RATES[currency];

function summarize(
  prices: Array<number | [number, string]>,
  total = prices.length,
  rates: typeof rateOf | (() => undefined) = rateOf,
) {
  const listings = prices.map((price, i) => {
    const [amount, currency] = Array.isArray(price)
      ? price
      : [price, "exalted"];
    return { id: `${i}`, amount, currency };
  });
  const summary = summarizePrices(listings, total, rates);
  return summary && { ...summary, oddIds: [...summary.oddIds] };
}

describe("summarizePrices", () => {
  it("covers the five cheapest sellers", () => {
    expect(summarize([15, 15, 16, 17, 18, 40, 90])).toEqual({
      low: 15,
      high: 18,
      currency: "exalted",
      oddIds: [],
      verdict: "steady",
    });
  });

  it.each([
    { name: "one", prices: [1, 16, 17, 20], odd: ["0"], low: 16 },
    {
      name: "several",
      prices: [1, 1, 2, 16, 17, 20],
      odd: ["0", "1", "2"],
      low: 16,
    },
  ])("leaves out $name bait price", ({ prices, odd, low }) => {
    expect(summarize(prices)).toMatchObject({
      low,
      oddIds: odd,
      verdict: "bait",
    });
  });

  it.each([
    { name: "prices that climb evenly", prices: [1, 2, 4, 8, 16, 32] },
    { name: "a cheap one with too few others to compare", prices: [1, 16, 17] },
    { name: "small neighbouring prices", prices: [1, 2, 2, 3, 3] },
    { name: "a price several sellers agree on", prices: [1, 1, 1, 3, 3, 3] },
  ])("does not call $name bait", ({ prices }) => {
    expect(summarize(prices)).toMatchObject({ low: 1, oddIds: [] });
  });

  it("warns when few are for sale or the prices are far apart", () => {
    expect(summarize([3, 9, 30])!.verdict).toBe("few");
    expect(summarize([5], 300)!.verdict).toBe("few_sellers");
    expect(summarize([10, 12, 18, 25, 40], 300)!.verdict).toBe("spread");
  });

  it("compares currencies by value and shows the most common one", () => {
    const prices: Array<number | [number, string]> = [
      90,
      [5, "chaos"],
      110,
      [1, "divine"],
      120,
    ];
    expect(summarize(prices)).toMatchObject({
      low: 90,
      high: 200,
      currency: "exalted",
    });
  });

  it("leaves out currencies it cannot convert", () => {
    expect(
      summarize([90, 100, [1, "divine"]], 9, () => undefined),
    ).toMatchObject({ low: 90, high: 100 });
  });

  it("gives no price when nobody set one", () => {
    expect(summarize([0, 0])).toBeUndefined();
    expect(summarize([])).toBeUndefined();
  });
});
