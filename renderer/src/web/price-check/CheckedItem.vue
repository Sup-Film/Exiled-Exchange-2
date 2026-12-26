<template>
  <div v-if="noUniqueSelection" class="flex min-h-0 flex-col">
    <item-header :item="item" />
    <div class="min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-3">
      <price-summary
        v-if="doSearch ? outcome?.state !== 'error' : true"
        class="mb-3"
        :outcome="outcome"
        :stale="!doSearch"
        :has-stats="itemStats.length > 0"
        :can-loosen="itemStats.some((stat) => !stat.disabled)"
        :per-piece="tradeAPI === 'bulk'"
        :stack-count="item.stackSize?.value"
        @loosen="loosen"
      />
      <price-trend :item="item" :filters="itemFilters" />
      <filters-block
        :filters="itemFilters"
        :stats="itemStats"
        :item="item"
        :presets="presets"
        @preset="selectPreset"
        @submit="doSearch = true"
      />
      <trade-listing
        v-if="tradeAPI === 'trade' && searched"
        ref="tradeService"
        :class="{ [$style.stale]: !doSearch }"
        @retry="retry"
        :filters="itemFilters"
        :stats="itemStats"
        :item="item"
      />
      <trade-bulk
        v-if="tradeAPI === 'bulk' && searched"
        ref="tradeService"
        :class="{ [$style.stale]: !doSearch }"
        @retry="retry"
        :filters="itemFilters"
        :item="item"
      />
      <stack-value :filters="itemFilters" :item="item" />
      <div
        v-if="showSupportLinks"
        class="mt-3 rounded-lg border border-gray-700 p-2"
      >
        <!-- <div class="mb-1">
          {{ t("Support development on") }}
          <a
            href="https://patreon.com/awakened_poe_trade"
            class="inline-flex align-middle animate__animated animate__fadeInRight"
            target="_blank"
            ><img class="inline h-5" src="/images/Patreon.svg"
          /></a>
        </div> -->
        <i18n-t keypath="app.thanks_3rd_party" tag="div">
          <a
            href="https://poe.ninja/support"
            target="_blank"
            class="rounded bg-gray-900 px-1"
            >poe.ninja</a
          >
        </i18n-t>
      </div>
      <tip v-else-if="showTip" :selected="showTip" />
      <item-check-links
        v-if="showItemCheck"
        class="mt-3"
        :item="item"
        :native="false"
      />
    </div>
    <footer
      v-if="!doSearch"
      class="flex shrink-0 items-center gap-2 border-t border-gray-700 p-3"
    >
      <button :class="$style.search" @click="doSearch = true">
        {{
          t(searched ? "price_summary.search_again" : "price_summary.search")
        }}
      </button>
      <trade-links v-if="tradeAPI === 'trade'" :get-link="makeTradeLink" />
    </footer>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, watch, ref, nextTick, computed } from "vue";
import { useI18n } from "vue-i18n";
import { ItemRarity, ItemCategory, ParsedItem } from "@/parser";
import TradeListing from "./trade/TradeListing.vue";
import TradeBulk from "./trade/TradeBulk.vue";
import TradeLinks from "./trade/TradeLinks.vue";
import { apiToSatisfySearch, getTradeEndpoint } from "./trade/common";
import PriceTrend from "./trends/PriceTrend.vue";
import FiltersBlock from "./filters/FiltersBlock.vue";
import { createPresets } from "./filters/create-presets";
import StackValue from "./stack-value/StackValue.vue";
import ItemHeader from "./ItemHeader.vue";
import PriceSummary from "./PriceSummary.vue";
import type { PriceOutcome } from "./trade/price-summary";
import Tip from "../help/Tip.vue";
import {
  CATEGORY_TO_TRADE_ID,
  createTradeRequest,
} from "./trade/pathofexile-trade";
import { AppConfig, TipsFrequency } from "@/web/Config";
import { FilterPreset, StatFilter } from "./filters/interfaces";
import { PriceCheckWidget } from "../overlay/interfaces";
import { useLeagues } from "@/web/background/Leagues";
import { randomTip, TIP_FREQUENCY_MAP } from "../help/tips";
import ItemCheckLinks from "../item-check/ItemCheckLinks.vue";

let _showSupportLinksCounter = 0;
let _showTipCounter = 15;

export default defineComponent({
  name: "CheckedItem",
  emits: ["item-editor-selection"],
  components: {
    TradeListing,
    TradeBulk,
    TradeLinks,
    PriceTrend,
    FiltersBlock,
    ItemHeader,
    PriceSummary,
    StackValue,
    Tip,
    ItemCheckLinks,
  },
  props: {
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
    advancedCheck: {
      type: Boolean,
      required: true,
    },
  },
  setup(props, ctx) {
    const widget = computed(() => AppConfig<PriceCheckWidget>("price-check")!);
    const leagues = useLeagues();

    const presets = ref<{ active: string; presets: FilterPreset[] }>(null!);
    const itemFilters = computed(
      () =>
        presets.value.presets.find(
          (preset) => preset.id === presets.value.active,
        )!.filters,
    );
    const itemStats = computed(
      () =>
        presets.value.presets.find(
          (preset) => preset.id === presets.value.active,
        )!.stats,
    );
    const doSearch = ref(false);
    // keeps the last result on screen, dimmed, while the filters are edited
    const searched = ref(false);
    const tradeAPI = ref<"trade" | "bulk">("bulk");

    // TradeListing.vue OR TradeBulk.vue
    const tradeService = ref<{
      execSearch(): void;
      cancel(): void;
      outcome: PriceOutcome;
    } | null>(null);

    watch(
      () => props.item,
      (item, prevItem) => {
        performance.mark("checked-item-item-changed");
        const prevCurrency =
          presets.value != null ? itemFilters.value.trade.currency : null;

        presets.value = createPresets(item, {
          league: leagues.selectedId.value!,
          collapseListings: widget.value.collapseListings,
          activateStockFilter: widget.value.activateStockFilter,
          searchStatRange: widget.value.searchStatRange,
          useEn:
            (AppConfig().language === "cmn-Hant" &&
              AppConfig().realm === "pc-ggg") ||
            AppConfig().preferredTradeSite === "www",
          currency:
            prevItem &&
            item.info.namespace === prevItem.info.namespace &&
            item.info.refName === prevItem.info.refName
              ? prevCurrency
              : widget.value.defaultCurrency,
          listingType: widget.value.listingType,
          defaultAllSelected: widget.value.defaultAllSelected,
        });

        if (
          // `item` is watched deeply, editing its runes must not send requests
          item === prevItem ||
          (!props.advancedCheck && !widget.value.smartInitialSearch) ||
          (props.advancedCheck && !widget.value.lockedInitialSearch)
        ) {
          doSearch.value = false;
        } else {
          doSearch.value = Boolean(
            item.rarity === ItemRarity.Unique ||
            item.category === ItemCategory.HeistBlueprint ||
            item.category === ItemCategory.SanctumRelic ||
            item.category === ItemCategory.Charm ||
            !CATEGORY_TO_TRADE_ID.has(item.category!) ||
            item.isUnidentified ||
            item.isVeiled ||
            itemStats.value.some((stat) => !stat.disabled),
          );
        }
        searched.value =
          doSearch.value || (item === prevItem && searched.value);

        tradeAPI.value = apiToSatisfySearch(
          props.item,
          itemStats.value,
          itemFilters.value,
        );

        if (tradeAPI.value === "bulk") {
          itemFilters.value.trade.listingType = "online";
        }
        performance.mark("checked-item-switch-item-end");
      },
      { immediate: true, deep: true },
    );

    watch(
      () => [props.item, doSearch.value],
      () => {
        if (doSearch.value === false) {
          tradeService.value?.cancel();
          return;
        }
        searched.value = true;

        tradeAPI.value = apiToSatisfySearch(
          props.item,
          itemStats.value,
          itemFilters.value,
        );

        // NOTE: child `trade-xxx` component renders/receives props on nextTick
        nextTick(() => {
          if (tradeService.value) {
            tradeService.value.execSearch();
          }
        });
      },
      { deep: false, immediate: true },
    );

    watch(
      () => [props.item, doSearch.value, itemStats.value, itemFilters.value],
      (curr, prev) => {
        const cItem = curr[0];
        const pItem = prev[0];
        const cIntaracted = curr[1];
        const pIntaracted = prev[1];

        if (cItem === pItem && cIntaracted === true && pIntaracted === true) {
          // force user to press Search button on change
          doSearch.value = false;
        }
      },
      { deep: true },
    );

    watch(
      () => [props.item, JSON.stringify(itemFilters.value.trade)],
      (curr, prev) => {
        const cItem = curr[0];
        const pItem = prev[0];
        const cTrade = curr[1];
        const pTrade = prev[1];

        if (cItem === pItem && cTrade !== pTrade) {
          nextTick(() => {
            doSearch.value = true;
          });
        }
      },
      { deep: false },
    );

    const noUniqueSelection = computed(() => {
      return !(
        props.item.rarity === ItemRarity.Unique &&
        props.item.isUnidentified &&
        props.item.info.unique == null
      );
    });

    function retry() {
      if (doSearch.value) tradeService.value!.execSearch();
      else doSearch.value = true;
    }

    /** Drops the modifier that is hardest to find on other items. */
    function loosen() {
      const bestTier = (stat: StatFilter) =>
        Math.min(...stat.sources.map((s) => s.modifier.info.tier ?? Infinity));
      const active = itemStats.value.filter((stat) => !stat.disabled);
      const rarest = active.reduce((a, b) =>
        bestTier(b) < bestTier(a) ? b : a,
      );
      rarest.disabled = true;
      // the watcher below turns the search off first
      nextTick(() => {
        doSearch.value = true;
      });
    }

    const showSupportLinks = ref(false);
    const showTip = ref(0);
    watch(
      () => [props.item, doSearch.value],
      ([cItem, cInteracted], [pItem]) => {
        if (
          _showSupportLinksCounter >= 13 &&
          (!cInteracted || tradeAPI.value === "bulk")
        ) {
          showSupportLinks.value = true;
          _showSupportLinksCounter = 0;
        } else {
          showSupportLinks.value = false;
          if (
            AppConfig().tipsFrequency !== TipsFrequency.Never &&
            (AppConfig().tipsFrequency === TipsFrequency.Always ||
              _showTipCounter >=
                TIP_FREQUENCY_MAP[AppConfig().tipsFrequency]) &&
            !cInteracted
          ) {
            _showTipCounter = 0;
            showTip.value = randomTip();
          } else {
            showTip.value = 0;
            if (cItem !== pItem) {
              _showTipCounter += 1;
            }
          }

          if (cItem !== pItem) {
            _showSupportLinksCounter += 1;
          }
        }
      },
    );

    watch(
      () => itemFilters.value.itemEditorSelection,
      (val) => {
        ctx.emit("item-editor-selection", val);
      },
      { deep: true },
    );

    const { t } = useI18n();

    return {
      t,
      itemFilters,
      itemStats,
      doSearch,
      tradeAPI,
      tradeService,
      outcome: computed(() => tradeService.value?.outcome),
      searched,
      showTip,
      noUniqueSelection,
      loosen,
      retry,
      showSupportLinks,
      presets: computed(() =>
        presets.value.presets.map((preset) => ({
          id: preset.id,
          active: preset.id === presets.value.active,
        })),
      ),
      selectPreset(id: string) {
        presets.value.active = id;
      },
      makeTradeLink() {
        return `https://${getTradeEndpoint()}/trade2/search/poe2/${itemFilters.value.trade.league}?q=${JSON.stringify(createTradeRequest(itemFilters.value, itemStats.value, props.item))}`;
      },
      showItemCheck: computed(() => widget.value.showItemCheck),
    };
  },
});
</script>

<style lang="postcss" module>
.search {
  @apply bg-accent;
  flex: 1;
  height: 2.25rem;
  border-radius: 9999px;
  color: #1c1600;
  font-weight: 600;

  &:hover {
    background: #ffdc72;
  }
}

.stale:not(:hover) {
  opacity: 0.4;
}
</style>
