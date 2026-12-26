import { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import {
  shallowRef,
  computed,
  shallowReactive,
  getCurrentScope,
  onScopeDispose,
} from "vue";
import { ItemFilters, StatFilter } from "../filters/interfaces";
import {
  SearchResult,
  PricingResult,
  createTradeRequest,
  requestTradeResultList,
  requestResults,
} from "@/web/price-check/trade/pathofexile-trade";
import { RateLimitError } from "./common";

const API_FETCH_LIMIT = 100;
const MIN_NOT_GROUPED = 7;
const MIN_GROUPED = 10;

export function useTradeApi() {
  let current: AbortController | undefined;
  if (getCurrentScope()) onScopeDispose(() => current?.abort());

  const error = shallowRef<string | null>(null);
  const done = shallowRef(false);
  const searchResult = shallowRef<SearchResult | null>(null);
  const fetchResults = shallowRef<PricingResult[]>([]);

  const groupedResults = computed(() => {
    const out: Array<PricingResult & { listedTimes: number }> = [];
    for (const result of fetchResults.value) {
      if (result == null) break;
      if (out.length === 0) {
        out.push({ listedTimes: 1, ...result });
        continue;
      }
      const existingRes = out.find(
        (added, idx) =>
          (added.accountName === result.accountName &&
            added.priceCurrency === result.priceCurrency &&
            added.priceAmount === result.priceAmount) ||
          (added.accountName === result.accountName && out.length - idx <= 2), // last or prev
      );
      if (existingRes) {
        if (existingRes.stackSize) {
          existingRes.stackSize += result.stackSize!;
        } else {
          existingRes.listedTimes += 1;
        }
      } else {
        out.push({ listedTimes: 1, ...result });
      }
    }
    return out;
  });

  async function search(
    filters: ItemFilters,
    stats: StatFilter[],
    item: ParsedItem,
  ) {
    current?.abort();
    current = new AbortController();
    const { signal } = current;
    const rows: PricingResult[] = shallowReactive([]);
    try {
      error.value = null;
      done.value = false;
      searchResult.value = null;
      fetchResults.value = rows;

      const request = createTradeRequest(filters, stats, item);
      const list = await requestTradeResultList(
        request,
        filters.trade.league,
        signal,
      );
      if (signal.aborted) return;
      searchResult.value = list;
      const { id, result } = list;

      const load = async (from: number) => {
        const ids = result.slice(from, from + 10);
        return ids.length
          ? await requestResults(id, ids, {
              accountName: AppConfig().accountName,
              signal,
            })
          : [];
      };

      // first two req are parallel, then sequential on demand
      const first = load(0);
      const second = load(10);
      second.catch(() => {});
      rows.push(...(await first));
      rows.push(...(await second));

      const available = Math.min(result.length, API_FETCH_LIMIT);
      for (let from = 20; from < available; from += 10) {
        const totalNotGrouped = groupedResults.value.filter(
          (res) => res.listedTimes <= 2,
        ).length;
        if (
          signal.aborted ||
          (totalNotGrouped >= MIN_NOT_GROUPED &&
            groupedResults.value.length >= MIN_GROUPED)
        ) {
          return;
        }
        rows.push(...(await load(from)));
      }
    } catch (err) {
      if (signal.aborted) return;
      // some prices are better than none
      if (err instanceof RateLimitError && rows.length) return;
      error.value = (err as Error).message;
    } finally {
      if (!signal.aborted) done.value = true;
    }
  }

  function cancel() {
    current?.abort();
  }

  return { error, done, searchResult, groupedResults, search, cancel };
}
