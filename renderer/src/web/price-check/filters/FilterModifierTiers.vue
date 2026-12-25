<template>
  <div
    v-if="tags.length"
    class="flex items-center gap-x-1 text-xs leading-none"
  >
    <template v-for="tag of tags">
      <ui-popover
        v-if="tag.hint"
        :delay="[80, null]"
        placement="bottom-start"
        boundary="#price-window"
      >
        <template #target>
          <span :class="$style[tag.type]">{{
            t("filters.tier_of", [tag.tier, tag.hint.count])
          }}</span>
        </template>
        <template #content>
          <div v-for="line of tag.hint.lines">{{ line }}</div>
        </template>
      </ui-popover>
      <span v-else :class="$style[tag.type]">{{
        t("filters.tier", [tag.tier])
      }}</span>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, computed } from "vue";
import { useI18n } from "vue-i18n";
import { ItemCategory, ParsedItem } from "@/parser";
import { FilterTag, StatFilter } from "./interfaces";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/widgets";
import UiPopover from "@/web/ui/Popover.vue";
import { tierHint, type TierHint } from "./tier-hint";

export default defineComponent({
  components: { UiPopover },
  props: {
    filter: {
      type: Object as PropType<StatFilter>,
      required: true,
    },
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18n();
    const alwaysShowTier = computed(
      () => AppConfig<PriceCheckWidget>("price-check")!.alwaysShowTier,
    );
    const tags = computed(() => {
      const { filter, item } = props;
      if (
        item.category === ItemCategory.Map ||
        item.category === ItemCategory.Tablet
      ) {
        return [];
      }
      const out: Array<{ type: string; tier: number; hint?: TierHint }> = [];
      for (const source of filter.sources) {
        const tier = source.modifier.info.tier;
        if (!tier) continue;
        const hint = tierHint(t, item, source.modifier);

        if (
          (filter.tag === FilterTag.Explicit ||
            filter.tag === FilterTag.Desecrated ||
            filter.tag === FilterTag.Fractured ||
            filter.tag === FilterTag.Crafted ||
            filter.tag === FilterTag.Pseudo ||
            filter.tag === FilterTag.Property) &&
          item.category !== ItemCategory.Jewel &&
          item.category !== ItemCategory.ClusterJewel &&
          item.category !== ItemCategory.MemoryLine
        ) {
          if (tier === 1) out.push({ type: "tier-1", tier, hint });
          else if (tier === 2) out.push({ type: "tier-2", tier, hint });
          else if (alwaysShowTier.value)
            out.push({ type: "tier-3-plus", tier, hint });
        } else if (tier >= 2) {
          // fractured, explicit-* filters
          out.push({ type: "not-tier-1", tier, hint });
        }
      }
      out.sort((a, b) => a.tier - b.tier);
      return out;
    });

    return { t, tags };
  },
});
</script>

<style lang="postcss" module>
.tier-1,
.tier-2,
.not-tier-1,
.tier-3-plus {
  @apply rounded px-1;
}

.tier-1 {
  @apply bg-yellow-500 text-black;
}
.tier-2 {
  @apply -my-px border border-yellow-500 text-yellow-500;
}
.tier-3-plus {
  @apply bg-gray-700 text-gray-300;
}
.not-tier-1 {
  @apply -my-px border border-black bg-gray-700 text-gray-300;
}
</style>
