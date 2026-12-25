import type { ParsedItem } from "@/parser";
import { tierInfo, type TierInfo } from "@/parser/mod-tiers";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";

export interface TierHint {
  count: number;
  lines: string[];
}

type Translate = (key: string, args: unknown[]) => string;

function rollText({ min, max }: { min: number; max: number }) {
  return min === max ? String(min) : `${min}–${max}`;
}

function describe(t: Translate, item: ParsedItem, info: TierInfo): string[] {
  const { best, bestAtItemLevel } = info;
  // " / " parts the numbers of one stat line, " + " the lines of a hybrid modifier
  const rolls = best.ranges
    .map((line) => line.map(rollText).join(" / "))
    .join(" + ");
  const lines = [t("filters.tier_best", [rolls, best.level])];
  if (bestAtItemLevel > 1) {
    lines.push(t("filters.tier_reachable", [item.itemLevel, bestAtItemLevel]));
  }
  return lines;
}

/** How good a modifier is compared to the best one this base can have. */
export function tierHint(
  t: Translate,
  item: ParsedItem,
  modifier: ParsedModifier,
): TierHint | undefined {
  const info = tierInfo(item, modifier);
  return info && { count: info.count, lines: describe(t, item, info) };
}
