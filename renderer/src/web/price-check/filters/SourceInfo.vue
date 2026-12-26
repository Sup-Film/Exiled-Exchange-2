<template>
  <div>
    <div :class="$style['modinfo']">{{ modText }}</div>
    <div v-for="line of hint?.lines" :key="line" class="text-gray-500">
      {{ line }}
    </div>
    <div v-for="stat of stats" :key="stat.text" class="flex items-baseline">
      <ItemModifierText
        :text="stat.text"
        :roll="stat.roll"
        :pair="stat.pair"
        :class="{ 'line-through': !stat.contributes }"
      />
      <div
        v-if="stat.contributes && stat.contribution"
        :class="$style['contribution']"
      >
        {{ stat.contribution }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { applyIncr } from "@/parser/advanced-mod-desc";
import { roundRoll } from "./util";
import { tierHint } from "./tier-hint";
import type { ParsedItem } from "@/parser";
import type { StatCalculated } from "@/parser/modifiers";
import type { StatFilter } from "./interfaces";

import ItemModifierText from "@/web/ui/ItemModifierText.vue";

const props = defineProps<{
  source: StatCalculated["sources"][number];
  filter: StatFilter;
  item: ParsedItem;
}>();

const { t } = useI18n();

const hint = computed(() => tierHint(t, props.item, props.source.modifier));

const modText = computed(() => {
  const { info } = props.source.modifier;

  let text = t(`item.mod_${info.type}`);
  if (info.name) {
    text += ` "${info.name}"`;
  }
  if (info.tier != null || info.rank != null) {
    text += hint.value
      ? ` (${t("filters.tier_of", [info.tier, hint.value.count])})`
      : ` (${t("item.mod_tier", [info.tier])})`;
  }
  if (info.rank != null) {
    text += ` (${t("item.mod_rank", [info.rank])})`;
  }
  return text;
});

const stats = computed(() => {
  const { stats } = props.source.modifier;
  const { stat: contribStat } = props.source.stat;

  let contribution = props.source.contributes?.value;
  if (contribution != null) {
    const filter = props.filter.roll!;
    contribution *= filter.isNegated ? -1 : 1;
    contribution = roundRoll(contribution, filter.dp);
  }

  return stats.map((parsed) => {
    if (parsed.stat.ref !== contribStat.ref) {
      return {
        text: parsed.translation.string,
        contributes: false,
      };
    }
    const scaled = applyIncr(props.source.modifier.info, parsed);
    parsed = scaled ?? parsed;
    if (!parsed.roll) {
      return {
        text: parsed.translation.string,
        contribution,
        contributes: true,
      };
    }

    const rollValue = parsed.roll.value * (parsed.translation.negate ? -1 : 1);
    return {
      text: parsed.translation.string,
      roll: roundRoll(rollValue, parsed.roll.dp),
      pair: scaled ? undefined : parsed.roll.pair,
      contribution: contribution!,
      contributes: true,
    };
  });
});
</script>

<style lang="postcss" module>
.modinfo {
  @apply text-gray-500;
  font-style: italic;
}

.contribution {
  margin-left: auto;
  @apply w-12;
  @apply rounded;
  @apply border border-gray-700;
  text-align: center;
  flex-shrink: 0;
}
</style>
