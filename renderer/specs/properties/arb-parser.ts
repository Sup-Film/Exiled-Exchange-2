import {
  init,
  CLIENT_STRINGS as _$,
  ITEMS_ITERATOR,
  STATS_ITERATOR,
  type BaseType,
  type Stat,
  type StatGroup,
  type StatOrGroup,
} from "@/assets/data";
import { parseClipboard } from "@/parser/Parser";
import type { ParsedItem } from "@/parser/ParsedItem";
import { setupTests } from "@specs/vitest.setup";

export const LANGS = [
  "en",
  "ru",
  "fr",
  "de",
  "pt",
  "es",
  "th",
  "ko",
  "cmn-Hant",
  "ja",
] as const;
export type Lang = (typeof LANGS)[number];

export const SEED = 20261222;

export async function loadLang(language: Lang) {
  setupTests({ language });
  await init(language);
}

/** Text the game puts on the clipboard: sections split by a dashed line. */
export function itemText(...sections: string[][]): string {
  return (
    sections
      .filter((section) => section.length)
      .map((section) => section.join("\n"))
      .join("\n--------\n") + "\n"
  );
}

export function nameplate(rarity: string, ...names: string[]): string[] {
  return [`${_$.ITEM_CLASS}X`, `${_$.RARITY}${rarity}`, ...names];
}

export function parse(text: string): ParsedItem {
  const result = parseClipboard(text);
  if (result.isErr()) throw new Error(`${result.error}\n${text}`);
  return result.value;
}

export function itemsOf(namespace: BaseType["namespace"]): BaseType[] {
  return Array.from(ITEMS_ITERATOR(`"namespace": "${namespace}"`)).filter(
    (item) => item.namespace === namespace,
  );
}

export function statEntries(): StatOrGroup[] {
  return Array.from(STATS_ITERATOR('"ref"')) as StatOrGroup[];
}

export function isGroup(entry: StatOrGroup): entry is StatGroup {
  return "stats" in entry;
}

export function allStats(): Stat[] {
  return statEntries().flatMap((entry) =>
    isGroup(entry) ? entry.stats : [entry],
  );
}

/** Every base refName that is printed under the same localized name. */
export function refNamesByName(items: BaseType[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const item of items) {
    out.set(item.name, [...(out.get(item.name) ?? []), item.refName]);
  }
  return out;
}

/**
 * Entries whose refName is listed under exactly one localized name. The other
 * entries are a known lookup defect, pinned by a COUNTEREXAMPLE test.
 */
export function singleNamed(items: BaseType[]): BaseType[] {
  const names = new Map<string, Set<string>>();
  for (const item of items) {
    names.set(
      item.refName,
      (names.get(item.refName) ?? new Set()).add(item.name),
    );
  }
  return items.filter((item) => names.get(item.refName)!.size === 1);
}

/** The line the game prints for a data matcher, `#` replaced by rolls. */
export function renderMatcher(text: string, rolls: number[]): string {
  let idx = 0;
  return text.replace(/#/g, () => String(rolls[idx++ % rolls.length]));
}

/** Natural augment socket capacity per equipment category, as in game. */
export const SOCKET_CAPACITY: Record<string, number> = {
  "Body Armour": 2,
  "Two Hand Axe": 2,
  "Two Hand Mace": 2,
  "Two Hand Sword": 2,
  "Crossbow": 2,
  "Bow": 2,
  "Warstaff": 2,
  "Staff": 2,
  "Talisman": 2,
  "TrapTool": 2,
  "Helmet": 1,
  "Gloves": 1,
  "Boots": 1,
  "One Hand Axe": 1,
  "One Hand Mace": 1,
  "One Hand Sword": 1,
  "Claw": 1,
  "Dagger": 1,
  "Focus": 1,
  "Spear": 1,
  "Flail": 1,
  "Wand": 1,
  "Buckler": 1,
  "Sceptre": 1,
  "Shield": 1,
  "Targe": 1,
  "CrestShield": 1,
  "Ring": 0,
  "Amulet": 0,
  "Belt": 0,
  "Quiver": 0,
  "Jewel": 0,
  "Charm": 0,
  "Flask": 0,
};

export function equipmentBases(): BaseType[] {
  return itemsOf("ITEM").filter(
    (item) =>
      item.craftable != null && item.craftable.category in SOCKET_CAPACITY,
  );
}
