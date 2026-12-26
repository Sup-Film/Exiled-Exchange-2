import { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import {
  Ref,
  ComputedRef,
  shallowRef,
  shallowReactive,
  computed,
  getCurrentScope,
  onScopeDispose,
} from "vue";
import { ItemFilters } from "../filters/interfaces";
import { BulkSearch, execBulkSearch, PricingResult } from "./pathofexile-bulk";

export function useBulkApi() {
  type BulkSearchExtended = Record<
    "xchgExalted" | "xchgChaos" | "xchgStable",
    {
      listed: Ref<BulkSearch | null>;
      listedLazy: ComputedRef<PricingResult[]>;
    }
  >;

  let current: AbortController | undefined;
  if (getCurrentScope()) onScopeDispose(() => current?.abort());

  const error = shallowRef<string | null>(null);
  const result = shallowRef<BulkSearchExtended | null>(null);

  async function search(item: ParsedItem, filters: ItemFilters) {
    current?.abort();
    current = new AbortController();
    const { signal } = current;
    try {
      error.value = null;
      result.value = null;

      // override, because at league start many players set wrong price, and this breaks optimistic search
      let have;
      switch (item.info.refName) {
        case "Exalted Orb":
          have = ["divine", "chaos"];
          break;
        case "Chaos Orb":
          have = ["divine", "exalted"];
          break;
        case "Divine Orb":
          have = ["exalted", "chaos"];
          break;
        default:
          have = ["divine", "exalted", "chaos"];
          break;
      }

      const optimisticSearch = await execBulkSearch(item, filters, have, {
        accountName: AppConfig().accountName,
        signal,
      });
      if (!signal.aborted) {
        result.value = {
          xchgStable: getResultsByHave(
            item,
            filters,
            optimisticSearch,
            "divine",
            signal,
          ),
          xchgExalted: getResultsByHave(
            item,
            filters,
            optimisticSearch,
            "exalted",
            signal,
          ),
          xchgChaos: getResultsByHave(
            item,
            filters,
            optimisticSearch,
            "chaos",
            signal,
          ),
        };
      }
    } catch (err) {
      if (!signal.aborted) {
        error.value = (err as Error).message;
      }
    }
  }

  function getResultsByHave(
    item: ParsedItem,
    filters: ItemFilters,
    preloaded: Array<BulkSearch | null>,
    have: "divine" | "exalted" | "chaos",
    signal: AbortSignal,
  ) {
    const _result = shallowRef(
      preloaded.some((res) => res?.haveTag === have)
        ? shallowReactive(preloaded.find((res) => res?.haveTag === have)!)
        : null,
    );
    const items = shallowRef<PricingResult[]>(_result.value?.listed ?? []);
    let requested: boolean = _result.value != null;

    const listedLazy = computed(() => {
      if (!requested) {
        (async function () {
          try {
            requested = true;
            _result.value = shallowReactive(
              (
                await execBulkSearch(item, filters, [have], {
                  accountName: AppConfig().accountName,
                  signal,
                })
              )[0]!,
            );
            items.value = _result.value.listed;
            if (signal.aborted) return;
            const otherHave =
              have === "divine"
                ? result.value?.xchgExalted?.listed.value
                : result.value?.xchgStable?.listed.value;
            // fix best guess we did while making optimistic search
            otherHave!.total -= _result.value.total;
          } catch (err) {
            if (!signal.aborted) {
              error.value = (err as Error).message;
            }
          }
        })();
      }

      return items.value;
    });

    return { listed: _result, listedLazy };
  }

  function cancel() {
    current?.abort();
  }

  return { error, result, search, cancel };
}
