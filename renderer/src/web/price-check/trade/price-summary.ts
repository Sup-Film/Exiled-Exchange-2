/** What a player reads first: how much the cheapest sellers ask. */
export interface PriceSummary {
  low: number;
  high: number;
  currency: string;
  /** Listings far below the rest, usually bait. Left out of the range. */
  oddIds: Set<string>;
  verdict: "bait" | "few" | "few_sellers" | "spread" | "steady";
}

export type PriceOutcome =
  | { state: "loading" | "empty" | "error" }
  | {
      state: "found";
      total: number;
      inexact?: boolean;
      /** Missing when no listing has a price that can be compared. */
      summary?: PriceSummary;
    };

interface Listing {
  id: string;
  amount: number;
  currency: string;
}

const CHEAPEST_COUNT = 5;
const FEW_LISTINGS = 5;
const FEW_SELLERS = 3;
const MAX_ODD = 3;
const ODD_GAP = 2.5;
const SPREAD_GAP = 1.5;

function mostCommonCurrency(listings: Listing[]): string {
  const counts = new Map<string, number>();
  let best = listings[0].currency;
  for (const { currency } of listings) {
    const count = (counts.get(currency) ?? 0) + 1;
    counts.set(currency, count);
    if (count > (counts.get(best) ?? 0)) best = currency;
  }
  return best;
}

/**
 * Counts the leading prices that sit far below a tight group of three.
 * The more sellers agree on a low price, the larger the gap has to be.
 */
function countOdd(sorted: number[]): number {
  for (let i = Math.min(MAX_ODD, sorted.length - 3); i > 0; i -= 1) {
    const jumps = sorted[i] >= sorted[i - 1] * ODD_GAP * i;
    if (jumps && sorted[i + 2] <= sorted[i] * SPREAD_GAP) return i;
  }
  return 0;
}

/**
 * @param total how many items match on the trade site
 * @param rateOf value of one unit of a currency, in any unit shared by all
 */
export function summarizePrices(
  listings: Listing[],
  total: number,
  rateOf: (currency: string) => number | undefined,
): PriceSummary | undefined {
  const priced = listings.filter((listing) => listing.amount > 0);
  if (!priced.length) return undefined;

  const currency = mostCommonCurrency(priced);
  const comparable = priced
    .map(({ id, amount, currency: paidIn }) => {
      if (paidIn === currency) return { id, amount };
      const from = rateOf(paidIn);
      const to = rateOf(currency);
      return from && to ? { id, amount: (amount * from) / to } : undefined;
    })
    .filter((listing) => listing !== undefined)
    .sort((a, b) => a.amount - b.amount);

  const odd = countOdd(comparable.map((listing) => listing.amount));
  const cheapest = comparable.slice(odd, odd + CHEAPEST_COUNT);
  const low = cheapest[0].amount;
  const high = cheapest[cheapest.length - 1].amount;

  let verdict: PriceSummary["verdict"] = "steady";
  if (odd) verdict = "bait";
  else if (total < FEW_LISTINGS) verdict = "few";
  else if (comparable.length < FEW_SELLERS) verdict = "few_sellers";
  else if (high > low * SPREAD_GAP) verdict = "spread";

  return {
    low,
    high,
    currency,
    oddIds: new Set(comparable.slice(0, odd).map((listing) => listing.id)),
    verdict,
  };
}
