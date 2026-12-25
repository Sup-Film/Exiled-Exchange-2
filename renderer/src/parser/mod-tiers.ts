import type { ParsedModifier } from "./advanced-mod-desc";
import { ItemRarity, type ParsedItem } from "./ParsedItem";
import type { ParsedStat } from "./stat-translations";

export interface TierInfo {
  /** tier printed on the item, 1 is best */
  tier: number;
  /** number of tiers this modifier has on this base */
  count: number;
  /**
   * rolls of tier 1, one entry per stat line of the modifier, holding one range
   * per number the game prints on that line
   */
  best: { level: number; ranges: Array<Array<{ min: number; max: number }>> };
  /** best tier that can roll at the item level of this item */
  bestAtItemLevel: number;
}

/** built by dataParser/src/mod_tiers.py */
interface ModTierData {
  /** base refName -> index into groups */
  bases: Record<string, number>;
  /** ladders that can roll on a base */
  groups: number[][];
  /** [1 prefix | 2 suffix, indexes into rows, tier 1 first] */
  ladders: Array<[number, number[]]>;
  /**
   * [required item level, modifier name, lines, numbers?]. lines holds three
   * entries per stat line: stat ref, min and max, signed and averaged like
   * ParsedStat.roll. numbers is present when a line prints several numbers and
   * has one entry per stat line: null, or a [min, max] per number
   */
  rows: Array<Row>;
}

type Row = [
  number,
  string,
  Array<string | number>,
  Array<Array<[number, number]> | null>?,
];

let data: ModTierData | undefined;

export async function loadModTiers(): Promise<void> {
  data = await (
    await fetch(`${import.meta.env.BASE_URL}data/mod-tiers.json`)
  ).json();
}

export function tierInfo(
  item: ParsedItem,
  modifier: ParsedModifier,
): TierInfo | undefined {
  const { name, tier, generation } = modifier.info;
  if (
    !data ||
    !name ||
    !tier ||
    (generation !== "prefix" && generation !== "suffix") ||
    (item.rarity !== ItemRarity.Magic && item.rarity !== ItemRarity.Rare) ||
    item.itemLevel === undefined ||
    item.info.namespace !== "ITEM"
  )
    return;
  const group = data.bases[item.info.refName];
  if (group === undefined) return;

  const { ladders, rows } = data;
  const gen = generation === "prefix" ? 1 : 2;
  let found: TierInfo | undefined;

  for (const id of data.groups[group]) {
    const [ladderGen, tiers] = ladders[id];
    if (ladderGen !== gen || tier > tiers.length) continue;

    const own = rows[tiers[tier - 1]];
    if (own[1] !== name || !printsSame(own[2], modifier.stats)) continue;

    const bestAt = tiers.findIndex((row) => rows[row][0] <= item.itemLevel!);
    const best = rows[tiers[0]];
    const ranges = printedRanges(best, modifier.stats);
    if (bestAt === -1 || !ranges) return;

    const info: TierInfo = {
      tier,
      count: tiers.length,
      best: { level: best[0], ranges },
      bestAtItemLevel: bestAt + 1,
    };
    // two modifiers of this base can share a name
    if (found && JSON.stringify(found) !== JSON.stringify(info)) return;
    found = info;
  }

  return found;
}

/** whether the ranges printed on the item are the ones of this tier */
function printsSame(
  lines: Array<string | number>,
  stats: ParsedStat[],
): boolean {
  if (stats.length * 3 !== lines.length) return false;

  return stats.every(({ stat, roll }) => {
    const at = lines.indexOf(stat.ref);
    return (
      at !== -1 &&
      roll !== undefined &&
      isClose(roll.min, lines[at + 1] as number) &&
      isClose(roll.max, lines[at + 2] as number)
    );
  });
}

/** lines in the order and with the sign the item prints them */
function printedRanges(
  [, , lines, numbers]: Row,
  stats: ParsedStat[],
): TierInfo["best"]["ranges"] | undefined {
  const ranges: TierInfo["best"]["ranges"] = [];
  for (const { stat, translation } of stats) {
    const at = lines.indexOf(stat.ref);
    if (at === -1) return;
    const line = numbers?.[at / 3] ?? [
      [lines[at + 1] as number, lines[at + 2] as number],
    ];
    ranges.push(
      line.map(([min, max]) =>
        translation.negate ? { min: -max, max: -min } : { min, max },
      ),
    );
  }
  return ranges;
}

function isClose(a: number, b: number) {
  return Math.abs(a - b) < 1e-6;
}
