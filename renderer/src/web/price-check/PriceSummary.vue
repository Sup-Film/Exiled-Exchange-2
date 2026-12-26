<template>
  <section class="rounded-xl bg-gray-900 p-4" aria-live="polite">
    <div v-if="view === 'ask'">
      <p class="text-base font-semibold text-gray-200">
        {{ t(hasStats ? ":ask_stats" : ":ask_search") }}
      </p>
      <p v-if="hasStats" class="text-gray-500">{{ t(":ask_stats_help") }}</p>
    </div>

    <div v-else-if="view === 'loading'" aria-busy="true">
      <p class="text-xs text-gray-500">{{ t(":loading") }}</p>
      <div class="mt-2 h-8 w-1/2 rounded bg-gray-700" />
      <div class="mt-2 h-4 w-3/4 rounded bg-gray-700" />
    </div>

    <div v-else-if="view === 'empty'">
      <p class="text-lg font-semibold text-gray-200">{{ t(":empty") }}</p>
      <template v-if="canLoosen">
        <p class="text-gray-500">{{ t(":empty_help") }}</p>
        <button class="btn mt-3" @click="emit('loosen')">
          {{ t(":loosen") }}
        </button>
      </template>
    </div>

    <div v-else-if="found" :class="{ 'opacity-40': stale }">
      <p class="text-xs text-gray-500">{{ t(":title") }}</p>
      <template v-if="found.summary">
        <p :class="$style.price">
          {{ manyForOne ? t(":pieces", [range]) : range }}
          <template v-if="manyForOne">{{ "= 1 " }}</template>
          <currency-icon :currency="found.summary.currency" class="mr-1" />
          <span class="text-lg font-semibold capitalize">{{
            found.summary.currency
          }}</span>
        </p>
        <p v-if="stackTotal">
          {{ t(":stack_total", [stackCount, stackTotal]) }}
          <span class="capitalize">{{ found.summary.currency }}</span>
        </p>
      </template>
      <p class="mt-1 flex gap-2 text-gray-500">
        <span
          class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
          :class="steady ? 'bg-good' : 'bg-warn'"
        />
        {{ note }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceOutcome } from "./trade/price-summary";
import CurrencyIcon from "./trade/CurrencyIcon.vue";

const props = defineProps<{
  outcome?: PriceOutcome;
  /** The filters changed after this price was found. */
  stale: boolean;
  hasStats: boolean;
  canLoosen: boolean;
  /** The price is for one piece of a stackable item. */
  perPiece: boolean;
  stackCount?: number;
}>();

const emit = defineEmits<{ (e: "loosen"): void }>();

const { t } = useI18nNs("price_summary");

const found = computed(() =>
  props.outcome?.state === "found" ? props.outcome : undefined,
);

const view = computed(() => {
  if (found.value) return "found";
  // an unfinished search is dropped when the filters change
  if (props.stale) return "ask";
  return props.outcome?.state === "empty" ? "empty" : "loading";
});

function amountText(value: number) {
  if (value < 1)
    return value.toLocaleString("en", { maximumSignificantDigits: 2 });
  const maximumFractionDigits = value < 10 ? 2 : value < 100 ? 1 : 0;
  return value.toLocaleString("en", { maximumFractionDigits });
}

/** "40 pieces = 1 Exalted" is easier to read than "0.025 Exalted". */
const manyForOne = computed(
  () => props.perPiece && found.value!.summary!.high < 1,
);

const range = computed(() => {
  const summary = found.value!.summary!;
  const [low, high] = manyForOne.value
    ? [1 / summary.high, 1 / summary.low]
    : [summary.low, summary.high];
  const [from, to] = [amountText(low), amountText(high)];
  return from === to ? from : `${from}–${to}`;
});

const stackTotal = computed(() => {
  const { stackCount } = props;
  if (!props.perPiece || !stackCount || stackCount < 2) return undefined;
  if (!found.value?.summary) return undefined;
  return amountText(found.value.summary.low * stackCount);
});

const steady = computed(() => found.value?.summary?.verdict === "steady");

const note = computed(() => {
  const { total, inexact, summary } = found.value!;
  const count = `${total.toLocaleString("en")}${inexact ? "+" : ""}`;
  if (!total) return t(":note_other_currency");
  if (!summary) return t(":note_no_price", [count]);
  return t(`:note_${summary.verdict}`, [count, summary.oddIds.size]);
});
</script>

<style lang="postcss" module>
.price {
  @apply text-gray-200;
  font-size: 2.125rem;
  line-height: 1.2;
  font-weight: 600;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;

  img {
    width: 0.85em;
    height: 0.85em;
    vertical-align: -0.12em;
  }
}
</style>
