<template>
  <img
    v-if="icon"
    :src="icon"
    alt=""
    class="inline-block h-[1.25em] w-[1.25em] max-w-none object-contain align-[-0.25em]"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { ITEM_BY_REF, TRADE_TAG_TO_REF } from "@/assets/data";
import { CONVERT_CURRENCY_REV } from "./common";

const props = defineProps<{ currency: string }>();

const ICONS: Record<string, string | undefined> = {
  exalted: "/images/exa.png",
  divine: "/images/divine.png",
  chaos: "/images/chaos.png",
};

const icon = computed(() => {
  if (ICONS[props.currency]) return ICONS[props.currency];

  const tag = CONVERT_CURRENCY_REV[props.currency] ?? props.currency;
  const ref = TRADE_TAG_TO_REF.get(tag);
  const found = ref && ITEM_BY_REF("ITEM", ref)?.[0].icon;
  return found === "%NOT_FOUND%" ? undefined : found;
});
</script>
