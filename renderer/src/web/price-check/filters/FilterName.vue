<template>
  <button
    v-if="filters.searchRelaxed"
    class="max-w-full truncate rounded-lg border bg-gray-900 px-2 leading-6"
    :class="showAsActive ? 'border-gray-600' : 'border-transparent'"
    @click="toggleAccuracy"
  >
    {{ label }}
  </button>
  <button
    v-if="filters.corrupted"
    class="whitespace-nowrap rounded-lg bg-gray-900 px-2 leading-6"
    @click="toggleCorrupted"
  >
    <span v-if="!filters.corrupted.value" class="text-gray-500">{{
      t("item.not_corrupted")
    }}</span>
    <span v-else-if="filters.corrupted.twice" class="text-red-400">{{
      t("item.twice_corrupted")
    }}</span>
    <span v-else class="text-red-400">{{ t("item.corrupted") }}</span>
  </button>
</template>

<script lang="ts">
import { defineComponent, PropType, computed } from "vue";
import { useI18n } from "vue-i18n";
import type { ParsedItem } from "@/parser";
import type { ItemFilters } from "./interfaces";
import { CATEGORY_TO_TRADE_ID } from "../trade/pathofexile-trade";

export default defineComponent({
  name: "FilterName",
  props: {
    filters: {
      type: Object as PropType<ItemFilters>,
      required: true,
    },
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18n();

    const label = computed(() => {
      const { filters } = props;
      const activeSearch =
        filters.searchRelaxed && !filters.searchRelaxed.disabled
          ? filters.searchRelaxed
          : filters.searchExact;

      if (activeSearch.name) {
        return activeSearch.name;
      }
      if (activeSearch.baseType) {
        return activeSearch.baseType;
      }
      if (activeSearch.category) {
        const tradeId = CATEGORY_TO_TRADE_ID.get(activeSearch.category)!;
        return t("item_category.prop", [
          t(`item_category.${tradeId.replace(".", "_")}`),
        ]);
      }

      return "??? Report if you see this text";
    });

    const showAsActive = computed(() => {
      const { filters } = props;
      return filters.searchRelaxed?.disabled;
    });

    function toggleAccuracy() {
      const { filters } = props;
      if (filters.searchRelaxed) {
        filters.searchRelaxed.disabled = !filters.searchRelaxed.disabled;
      }
    }

    function toggleCorrupted() {
      const { filters } = props;
      if (filters.corrupted) {
        filters.corrupted.value = !filters.corrupted.value;
      }
    }

    return {
      t,
      label,
      showAsActive,
      toggleAccuracy,
      toggleCorrupted,
    };
  },
});
</script>
