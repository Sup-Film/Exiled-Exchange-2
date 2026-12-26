<template>
  <div v-if="card" class="price-check-theme" :class="$style.card">
    <header class="flex items-start gap-3 p-3">
      <div
        v-if="card.icon"
        class="flex shrink-0 justify-center rounded-lg bg-gray-900 p-1"
      >
        <ui-detailed-item-img
          :icon="card.icon.url"
          :item-width="card.icon.w"
          :item-height="card.icon.h"
          :sockets="card.sockets"
          :style="card.iconSize"
        />
      </div>
      <div class="min-w-0 flex-1">
        <div class="text-base font-semibold leading-snug" :class="card.color">
          {{ card.name }}
        </div>
        <div v-if="card.base" class="text-gray-300">{{ card.base }}</div>
        <div v-if="card.details" class="text-xs text-gray-500">
          {{ card.details }}
        </div>
      </div>
      <div class="shrink-0 text-right">
        <template v-if="result.priceAmount">
          <div class="text-base font-semibold tabular-nums">
            <currency-icon :currency="result.priceCurrency" class="mr-1" />{{
              result.priceAmount
            }}
          </div>
          <div class="text-xs capitalize text-gray-500">
            {{ result.priceCurrency }}
          </div>
        </template>
        <div v-else class="text-xs text-gray-500">
          {{ t("price_summary.no_price") }}
        </div>
      </div>
    </header>

    <div
      v-if="card.compared"
      class="flex flex-wrap items-center gap-x-3 border-t border-gray-700 bg-gray-900 px-3 py-1.5 text-xs"
    >
      <span class="mr-auto text-gray-300">{{
        t("price_summary.compared")
      }}</span>
      <span class="text-good">● {{ t("price_summary.theirs_better") }}</span>
      <span :class="$style.worse">● {{ t("price_summary.mine_better") }}</span>
    </div>

    <div v-if="card.sections.length" :class="$style.body">
      <template v-for="(rows, index) of card.sections" :key="index">
        <div v-if="index" class="col-span-3 my-1 border-t border-gray-700" />
        <template v-for="(row, n) of rows" :key="n">
          <div
            v-if="row.value !== undefined"
            class="flex min-w-0 justify-between gap-3 py-px"
          >
            <span class="text-gray-400">{{ row.text }}</span>
            <span
              class="text-right font-semibold tabular-nums"
              :class="row.color"
              >{{ row.value }}</span
            >
          </div>
          <div
            v-else
            class="min-w-0 whitespace-pre-line py-px"
            :class="row.color"
          >
            {{ row.text }}
          </div>
          <div class="py-px text-right font-semibold tabular-nums">
            <span
              v-if="row.diff"
              class="whitespace-nowrap pl-3"
              :class="$style[row.diff.verdict]"
              ><span
                v-if="row.diff.total"
                class="mr-1 text-xs font-normal text-gray-500"
                >{{ t("price_summary.total") }}</span
              >{{ row.diff.text }}</span
            >
          </div>
          <div class="flex flex-col items-end gap-0.5 py-px">
            <span
              v-for="(pill, p) of row.pills"
              :key="p"
              class="ml-2 whitespace-nowrap rounded-full px-2 text-xs leading-5"
              :class="$style[pill.type]"
              >{{ pill.text }}</span
            >
          </div>
        </template>
      </template>
    </div>

    <p v-if="card.atQuality" class="px-3 pb-1.5 text-xs text-gray-500">
      {{ t("price_summary.at_quality") }}
    </p>

    <div
      v-if="card.tags.length"
      class="flex flex-wrap gap-1 border-t border-gray-700 px-3 py-1.5"
    >
      <span
        v-for="(tag, n) of card.tags"
        :key="n"
        class="rounded-full px-2 text-xs leading-5"
        :class="$style[`tag-${tag.color}`] ?? $style['tag-other']"
        >{{ tag.text }}</span
      >
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { useI18n } from "vue-i18n";
import { ItemRarity, ParsedItem } from "@/parser/ParsedItem";
import UiDetailedItemImg from "@/web/ui/UiDetailedItemImg.vue";
import CurrencyIcon from "./CurrencyIcon.vue";
import { compareItems, LineDiff } from "./compare-items";
import { DisplayItemLine, PricingResult } from "./pathofexile-trade";

const RARITY_COLORS: Record<string, string | undefined> = {
  [ItemRarity.Magic]: "text-indigo-300",
  [ItemRarity.Rare]: "text-rare",
  [ItemRarity.Unique]: "text-orange-400",
};

// keyed by the colour numbers of the trade site, all readable on the card
const TEXT_COLORS: Record<number, string | undefined> = {
  1: "text-[#a9bcff]", // raised by a modifier
  2: "text-[#ff8f8f]", // unmet
  4: "text-[#ff9a7a]", // fire
  5: "text-[#7cc4ff]", // cold
  6: "text-[#ffe566]", // lightning
  7: "text-[#e2a1f0]", // chaos
  8: "text-orange-400",
  9: "text-gray-500",
  12: "text-blue-300",
  13: "text-gray-500",
  14: "text-purple-300",
  15: "text-pink-200",
  25: "text-[#a9bcff]", // granted skill
  8729: "text-[#8fd0ff]", // enchant and rune
  8730: "text-[#d9b779]", // fractured
  8731: "text-[#7fd9c4]", // desecrated
  8732: "text-orange-300", // sanctified
  8733: "text-[#ff94b8]", // mutated
};

export default defineComponent({
  components: {
    UiDetailedItemImg,
    CurrencyIcon,
  },
  props: {
    result: {
      type: Object as PropType<PricingResult>,
      required: true,
    },
    /** The item being price checked. */
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18n();
    const theirs = props.result.displayItem;
    if (!theirs) return { t, card: undefined };

    // mounted on hover only, so this is when the comparison is worked out
    const diffs = compareItems(props.item, theirs);

    function tierPills(tier: string | undefined) {
      return (tier ?? "")
        .split("+")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const affix = /^([PS])(\d+)$/.exec(part);
          if (!affix) return { text: part, type: "tier-other" };
          const prefix = affix[1] === "P";
          const rank = Number(affix[2]);
          // crafted modifiers come as tier 0, which is no tier at all
          if (!rank) {
            const key = prefix ? "has_empty_prefix" : "has_empty_suffix";
            return { text: t(`item.${key}`), type: "tier-other" };
          }
          return {
            text: t(
              prefix
                ? "price_summary.prefix_tier"
                : "price_summary.suffix_tier",
              [rank],
            ),
            type: rank <= 2 ? `tier-${rank}` : "tier-other",
          };
        });
    }

    function diffView(diff: LineDiff | undefined) {
      if (!diff) return;
      const amount = Math.abs(diff.delta).toLocaleString("en", {
        maximumFractionDigits: 2,
      });
      return {
        verdict: diff.verdict,
        total: diff.total,
        text: !diff.delta ? "=" : `${diff.delta > 0 ? "+" : "−"}${amount}`,
      };
    }

    /** A translated property name without the punctuation around its value. */
    const label = (key: string) => t(key).replace(/[\s:：+%]+$/, "");

    // names the site sends for which the app has its own, translated, words
    const OWN_WORDS: Record<string, string | undefined> = {
      "Quality: {0}": "item.quality",
      "Level ": "item.requires_level",
    };

    function propRow(line: DisplayItemLine) {
      const hasValue = line.value !== undefined && line.value !== "";
      return {
        text: label(OWN_WORDS[line.text] ?? line.text),
        value: hasValue ? String(line.value) : undefined,
        color: TEXT_COLORS[line.color] ?? "text-gray-200",
        diff: diffView(diffs.get(line)),
        pills: [],
      };
    }

    function modRow(line: DisplayItemLine) {
      // on a modifier "raised" is the normal case, so it stays neutral
      const color = line.color === 1 ? undefined : TEXT_COLORS[line.color];
      return {
        text: line.text,
        value: undefined,
        color: color ?? "text-gray-200",
        diff: diffView(diffs.get(line)),
        pills: tierPills(line.tier),
      };
    }

    const nameBlock = theirs.nameBlock ?? [];
    // the first property without a value names the item class
    const itemClass = nameBlock[0]?.value === "" ? nameBlock[0] : undefined;
    const itemProps = theirs.itemProps ?? [];
    const itemLevel = itemProps.find((l) => l.text === "item.item_level");
    // "1 Crafted Modifiers" and the like are footnotes, not stats to read
    const isCount = (line: DisplayItemLine) =>
      line.stat?.id.startsWith("pseudo.pseudo_number_of") ?? false;
    const pseudoMods = theirs.pseudoMods ?? [];
    const details = [
      itemClass && label(itemClass.text),
      itemLevel && t("price_summary.item_level", [itemLevel.value]),
    ]
      .filter(Boolean)
      .join(" · ");

    const sections = [
      nameBlock.filter((line) => line !== itemClass).map(propRow),
      itemProps.filter((line) => line !== itemLevel).map(propRow),
      (theirs.enchantMods ?? []).map(modRow),
      (theirs.runeMods ?? []).map(modRow),
      (theirs.grantSkill ?? []).map(propRow),
      (theirs.implicitMods ?? []).map(modRow),
      [
        ...(theirs.fracturedMods ?? []),
        ...(theirs.explicitMods ?? []),
        ...(theirs.craftedMods ?? []),
        ...(theirs.desecratedMods ?? []),
        ...(theirs.mutatedMods ?? []),
        ...(theirs.veiledMods ?? []),
      ].map(modRow),
      pseudoMods.filter((line) => !isCount(line)).map(modRow),
    ].filter((rows) => rows.length);

    const [name, base] = theirs.title;
    const { icon } = theirs;
    // one inventory cell is 3rem, so this keeps the picture in 4.5 x 6rem
    const zoom = icon && Math.min(1, 1.5 / icon.w, 2 / icon.h);

    return {
      t,
      card: {
        name,
        base,
        details,
        color: RARITY_COLORS[theirs.rarity] ?? "text-gray-200",
        icon: icon?.url ? icon : undefined,
        iconSize: icon && { zoom, height: `${icon.h * 3}rem` },
        sockets: theirs.sockets,
        sections,
        compared: diffs.size > 0,
        atQuality: [...diffs.values()].some((diff) => diff.atQuality),
        tags: [
          ...(theirs.itemTags ?? []).map((tag) => ({
            text: t(tag.text),
            color: tag.color,
          })),
          ...pseudoMods
            .filter(isCount)
            .map((line) => ({ text: line.text, color: 0 })),
        ],
      },
    };
  },
});
</script>

<style lang="postcss" module>
.card {
  @apply flex w-max min-w-[20rem] max-w-[26rem] flex-col overflow-y-auto rounded-xl border border-gray-700 bg-gray-800 text-left text-sm leading-snug text-gray-200 shadow-xl;
  max-height: calc(100vh - 1rem);
  overflow-wrap: anywhere;

  > * {
    @apply shrink-0;
  }

  &::-webkit-scrollbar {
    width: 0.5rem;
  }

  &::-webkit-scrollbar-thumb {
    @apply rounded-full bg-gray-700 shadow-none;
  }
}

.body {
  @apply grid content-start items-start border-t border-gray-700 px-3 py-1.5;
  grid-template-columns: minmax(0, 1fr) auto auto;
}

.better {
  @apply text-good;
}
.worse {
  color: #ff8f8f;
}
.same {
  @apply text-gray-500;
}
.neutral {
  @apply text-gray-300;
}

.tier-1,
.tier-2,
.tier-other {
  @apply bg-gray-700;
}
.tier-1 {
  background: #1e3b2d;
  color: #a9ecc6;
}
.tier-2 {
  @apply text-accent;
}
.tier-other {
  @apply text-gray-300;
}

.tag-2,
.tag-other,
.tag-8732 {
  @apply bg-gray-700 text-gray-300;
}
.tag-2 {
  background: #3f1f24;
  color: #ffb3b3;
}
.tag-8732 {
  color: #f0b37e;
}
</style>
