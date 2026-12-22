import { resolveFirstStatRef } from "@/assets/data";
import { ItemCategory } from "@/parser";
import { ModifierType, StatCalculated } from "@/parser/modifiers";
import { createVirtualItem, ParsedItem } from "@/parser/ParsedItem";
import { ParsedStat } from "@/parser/stat-translations";

export function createTestCreateOptions(): {
  league: string;
  currency: string | null;
  listingType: "securable" | undefined;
  collapseListings: "app" | "api";
  activateStockFilter: boolean;
  searchStatRange: number;
  exact: boolean;
  useEn: boolean;
  defaultAllSelected: boolean;
} {
  return {
    league: "Standard",
    currency: null,
    listingType: undefined,
    collapseListings: "app",
    activateStockFilter: false,
    searchStatRange: 10,
    exact: false,
    useEn: true,
    defaultAllSelected: false,
  };
}

export function createTestItem(): ParsedItem {
  return {
    ...createVirtualItem({} as unknown as ParsedItem),
    isUnidentified: false,
    info: {
      refName: "test",
      namespace: "ITEM",
      craftable: {
        category: ItemCategory.Unknown,
      },
      name: "",
      icon: "",
      tags: [],
    },
  };
}

export function createParsedStat(
  statRef: string,
  value: number,
  opts?: {
    roll?: { min: number; max: number };
  },
): ParsedStat {
  const stat = resolveFirstStatRef(statRef)!;

  return {
    stat,
    translation: stat.matchers[0],
    roll: {
      unscalable: false,
      dp: stat.dp || false,
      value: value,
      min: opts?.roll ? opts.roll.min : value,
      max: opts?.roll ? opts.roll.max : value,
    },
  };
}

export function makeCalcStat(
  ref: string,
  value: number,
  opts: {
    type?: ModifierType;
    tier?: number;
    roll?: { min: number; max: number };
  } = {
    type: ModifierType.Explicit,
  },
): StatCalculated {
  const parsedStat = createParsedStat(ref, value, opts);
  const type = opts.type ?? ModifierType.Explicit;

  return {
    stat: parsedStat.stat,
    type,
    sources: [
      {
        contributes: parsedStat.roll,
        modifier: {
          info: {
            tier: opts.tier,
            type,
            tags: [],
          },
          stats: [parsedStat],
        },
        stat: parsedStat,
      },
    ],
  };
}
