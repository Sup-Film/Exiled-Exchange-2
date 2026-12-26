import { pseudoStatByRef, StatBetter, type Stat } from "@/assets/data";
import { propAt20Quality, QUALITY_STATS } from "@/parser/calc-q20";
import { ARMOUR, WEAPON } from "@/parser/meta";
import { ModifierType, statSourcesTotal } from "@/parser/modifiers";
import type { ParsedItem } from "@/parser/ParsedItem";
import { PSEUDO_RULES } from "../filters/pseudo";
import type { DisplayItem, DisplayItemLine } from "./pathofexile-trade";

export interface LineDiff {
  /** Theirs minus mine, counted the way their line is worded. */
  delta: number;
  verdict: "better" | "worse" | "same" | "neutral";
  /** Stands for several lines of one stat added together. */
  total?: true;
  /** Both sides were counted at 20% quality. */
  atQuality?: true;
}

export type ItemDiffs = Map<DisplayItemLine, LineDiff>;

/**
 * How the lines of a listed item differ from mine. A line gets no entry when
 * my item lacks the stat, or when the difference cannot be known for sure.
 */
export function compareItems(mine: ParsedItem, theirs: DisplayItem): ItemDiffs {
  const diffs: ItemDiffs = new Map();
  compareProps(mine, theirs, diffs);
  compareMods(mine, theirs, diffs);
  comparePseudo(mine, theirs, diffs);
  return diffs;
}

function lineDiff(
  delta: number,
  better: StatBetter,
  wording: 1 | -1 = 1,
): LineDiff {
  const rounded = Math.round(delta * 100) / 100;
  if (!rounded) return { delta: 0, verdict: "same" };
  const gain = rounded * better;
  return {
    delta: rounded * wording,
    verdict: !gain ? "neutral" : gain > 0 ? "better" : "worse",
  };
}

function compareProps(mine: ParsedItem, theirs: DisplayItem, diffs: ItemDiffs) {
  const weapon = mine.category != null && WEAPON.has(mine.category);
  if (!weapon && !(mine.category != null && ARMOUR.has(mine.category))) return;

  const lines = theirs.nameBlock ?? [];
  const find = (text: string) => lines.find((line) => line.text === text);
  const num = (line: DisplayItemLine | undefined) =>
    line ? parseFloat(String(line.value)) : 0;

  const compare = (
    text: string,
    own: number | undefined,
    better = StatBetter.PositiveRoll,
  ) => {
    const line = find(text);
    if (line && own) diffs.set(line, lineDiff(num(line) - own, better));
  };

  const quality = lines.find((line) => line.isQuality);
  if (quality && mine.quality) {
    diffs.set(
      quality,
      lineDiff(num(quality) - mine.quality, StatBetter.PositiveRoll),
    );
  }

  // The trade site gives DPS and defences at 20% quality, which an item that
  // can no longer be changed only reaches if it already has it.
  const reachable = !theirs.locked || num(quality) >= 20;
  // My sheet shows rounded damage, so the very same item can be this far off
  // once quality and attack speed are multiplied in.
  const tolerance = weapon ? 1.1 * (mine.weaponAS ?? 1) + 0.5 : 1;
  const compareAtQuality = (text: string, own: number | undefined) => {
    const line = find(text);
    if (!line || !own || !reachable) return;
    const delta = Math.round(num(line) - own);
    diffs.set(line, {
      ...lineDiff(
        Math.abs(delta) > tolerance ? delta : 0,
        StatBetter.PositiveRoll,
      ),
      atQuality: true,
    });
  };
  const at20 = (
    total: number | undefined,
    stats: keyof typeof QUALITY_STATS,
  ) =>
    total
      ? propAt20Quality(total, QUALITY_STATS[stats], mine).roll.value
      : undefined;

  if (weapon) {
    const aps = mine.weaponAS ?? 0;
    const physical = (at20(mine.weaponPHYSICAL, "PHYSICAL_DAMAGE") ?? 0) * aps;
    const elemental = (mine.weaponELEMENTAL ?? 0) * aps;
    compareAtQuality("item.physical_dps", physical);
    const elementalLine = find("item.elemental_dps");
    if (elementalLine && elemental) {
      const delta = Math.round(num(elementalLine) - elemental);
      diffs.set(elementalLine, lineDiff(delta, StatBetter.PositiveRoll));
    }

    // chaos damage is in the site's total but not in mine
    const theirChaos =
      num(find("item.total_dps")) -
        num(find("item.physical_dps")) -
        num(elementalLine) >
      1;
    if (!mine.weaponCHAOS && !theirChaos) {
      compareAtQuality("item.total_dps", physical + elemental);
    }

    compare("item.aps", mine.weaponAS);
    compare("item.crit", mine.weaponCRIT);
    compare("item.reload_time", mine.weaponRELOAD, StatBetter.NegativeRoll);
    // quality raises spirit, so only equal qualities compare
    if (num(quality) === (mine.quality ?? 0)) {
      compare("item.spirit", mine.weaponSPIRIT);
    }
  } else {
    const rounded = (value: number | undefined) =>
      value ? Math.round(value) : undefined;
    compareAtQuality("item.armour", rounded(at20(mine.armourAR, "ARMOUR")));
    compareAtQuality(
      "item.evasion_rating",
      rounded(at20(mine.armourEV, "EVASION")),
    );
    compareAtQuality(
      "item.energy_shield",
      rounded(at20(mine.armourES, "ENERGY_SHIELD")),
    );
    compare("item.block", mine.armourBLOCK);
  }
}

/** The number a line shows, a range counting as its average. */
function shownValue(text: string, statRef: string): number | undefined {
  const numbers = (text.match(/[+-]?\d+(?:\.\d+)?/g) ?? []).map(Number);
  // numbers that are part of the stat itself, as in "per 10 Strength"
  for (const fixed of statRef.match(/\d+(?:\.\d+)?/g) ?? []) {
    const at = numbers.findIndex((n) => Math.abs(n) === Number(fixed));
    if (at !== -1) numbers.splice(at, 1);
  }
  const expected = statRef.split("#").length - 1;
  if (numbers.length !== expected || (expected !== 1 && expected !== 2)) return;
  return numbers.reduce((sum, n) => sum + n, 0) / expected;
}

/**
 * The line's value with the sign the parser gives my stats, where "reduced"
 * is negative. `wording` turns a difference back into the line's own words.
 */
function lineValue(
  line: DisplayItemLine,
  stat: Stat,
): { value: number; wording: 1 | -1 } | undefined {
  const shown = shownValue(line.text, stat.ref);
  if (shown === undefined) return;
  const sign = line.stat?.sign;
  let value = shown;
  if (sign) {
    value = Math.abs(shown) * sign * (stat.trade.inverted ? -1 : 1);
    // The site signs some "less" stats as positive while the parser does not.
    const reduced = /\b(?:reduced|less|fewer|slower)\b/i.test(line.text);
    const twoWordings = stat.matchers.some((m) => m.negate);
    if (twoWordings && shown > 0 && reduced !== value < 0) return;
  } else if (stat.trade.inverted || stat.matchers.some((m) => m.negate)) {
    // the words may say "reduced", and nothing else tells the sign
    return;
  }
  return { value, wording: value * shown < 0 ? -1 : 1 };
}

function compareMods(mine: ParsedItem, theirs: DisplayItem, diffs: ItemDiffs) {
  const lines = [
    theirs.enchantMods,
    theirs.runeMods,
    theirs.implicitMods,
    theirs.fracturedMods,
    theirs.explicitMods,
    theirs.craftedMods,
    theirs.desecratedMods,
    theirs.mutatedMods,
  ].flatMap((block) => block ?? []);
  // a line the site sent no id for could be more of a stat being added up
  if (lines.some((line) => !line.stat)) return;

  const totals = new Map<string, { stat: Stat; value: number | undefined }>();
  const refById = new Map<string, string | null>();
  for (const calc of mine.statsByType) {
    const { stat, sources } = calc;
    if (calc.type === ModifierType.Pseudo || stat.trade.option) continue;

    for (const id of Object.values(stat.trade.ids).flat()) {
      const known = refById.get(id);
      refById.set(
        id,
        known === undefined || known === stat.ref ? stat.ref : null,
      );
    }
    const value =
      sources.length && sources.every((source) => source.contributes)
        ? statSourcesTotal(sources)!.value
        : undefined;
    const sum = totals.get(stat.ref);
    totals.set(stat.ref, {
      stat,
      value: !sum
        ? value
        : sum.value === undefined || value === undefined
          ? undefined
          : sum.value + value,
    });
  }

  const shared = new Map<string, DisplayItemLine[]>();
  for (const line of lines) {
    const ref = refById.get(line.stat!.id);
    if (!ref) continue;
    const group = shared.get(ref);
    if (group) group.push(line);
    else shared.set(ref, [line]);
  }

  for (const [ref, group] of shared) {
    const { stat, value: own } = totals.get(ref)!;
    if (!ref.includes("#")) {
      // "an additional bolt" is worded without its number, "2 additional" is not
      const hidesNumber = stat.matchers.some(
        (m) => m.string.includes("#") || m.value != null || m.negate,
      );
      if (hidesNumber) continue;
      for (const line of group) diffs.set(line, { delta: 0, verdict: "same" });
      continue;
    }
    if (own === undefined) continue;

    let sum = 0;
    let wording: 1 | -1 = 1;
    let known = true;
    for (const line of group) {
      const read = lineValue(line, stat);
      if (!read) {
        known = false;
        break;
      }
      sum += read.value;
      wording = read.wording;
    }
    if (!known) continue;

    const diff = lineDiff(sum - own, stat.better, wording);
    if (group.length > 1) diff.total = true;
    diffs.set(group[group.length - 1], diff);
  }
}

/** The site's own totals, such as total Elemental Resistance. */
function comparePseudo(
  mine: ParsedItem,
  theirs: DisplayItem,
  diffs: ItemDiffs,
) {
  for (const line of theirs.pseudoMods ?? []) {
    if (!line.stat) continue;
    for (const rule of PSEUDO_RULES) {
      // "to all" totals are the lowest of several stats rather than a sum
      if (rule.group === "to_all_res" || rule.group === "to_all_attrs") {
        continue;
      }
      const stat = pseudoStatByRef(rule.pseudo);
      if (!stat?.trade.ids.pseudo?.includes(line.stat.id)) continue;

      let own: number | undefined;
      for (const calc of mine.statsByType) {
        if (calc.type === ModifierType.Pseudo) continue;
        const part = rule.stats.find(({ ref }) => ref === calc.stat.ref);
        if (!part) continue;
        const total = statSourcesTotal(calc.sources);
        if (!total) {
          own = undefined;
          break;
        }
        own = (own ?? 0) + total.value * (part.multiplier ?? 1);
      }
      const read = lineValue(line, stat);
      if (own !== undefined && read) {
        diffs.set(line, lineDiff(read.value - own, stat.better, read.wording));
      }
      break;
    }
  }
}
