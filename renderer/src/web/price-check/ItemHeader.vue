<template>
  <header class="shrink-0 px-4 pb-3 pt-2">
    <h1 class="truncate text-base font-semibold" :class="color">
      {{ item.info.name }}
    </h1>
    <p v-if="details" class="truncate text-xs text-gray-500">{{ details }}</p>
  </header>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import { ItemRarity, type ParsedItem } from "@/parser";
import { ITEM_BY_REF } from "@/assets/data";

const props = defineProps<{ item: ParsedItem }>();

const { t } = useI18nNs("price_summary");

const color = computed(() => {
  switch (props.item.rarity) {
    case ItemRarity.Unique:
      return "text-orange-400";
    case ItemRarity.Rare:
      return "text-rare";
    case ItemRarity.Magic:
      return "text-indigo-300";
    default:
      return "text-gray-200";
  }
});

const details = computed(() => {
  const { info, itemLevel } = props.item;
  const parts: string[] = [];
  if (info.unique) {
    const [base] = ITEM_BY_REF("ITEM", info.unique.base) ?? [];
    parts.push(base?.name ?? info.unique.base);
  }
  if (itemLevel) parts.push(t(":item_level", [itemLevel]));
  return parts.join(" · ");
});
</script>
