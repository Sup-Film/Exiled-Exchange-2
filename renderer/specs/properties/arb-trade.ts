import * as fc from "fast-check";
import { parseClipboard, type ParsedItem } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import type { FilterPreset } from "@/web/price-check/filters/interfaces";

export interface Roll {
  value: number;
  min: number;
  max: number;
}

export interface ModDef {
  generation: "Prefix" | "Suffix";
  line: (roll: Roll) => string;
  lo: number;
  hi: number;
}

const ranged = (r: Roll) => `${r.value}(${r.min}-${r.max})`;
const mod = (
  generation: ModDef["generation"],
  line: ModDef["line"],
  lo = 5,
  hi = 60,
): ModDef => ({ generation, line, lo, hi });

/** Stats whose item line can read either "increased" or "reduced". */
export const SIGNED_STATS = {
  rarity: {
    ref: "#% increased Rarity of Items found",
    generation: "Suffix",
    text: "Rarity of Items found",
  },
  manaRegen: {
    ref: "#% increased Mana Regeneration Rate",
    generation: "Suffix",
    text: "Mana Regeneration Rate",
  },
  areaOfEffect: {
    ref: "#% increased Area of Effect",
    generation: "Prefix",
    text: "Area of Effect",
  },
  charmCharges: {
    ref: "#% reduced Charm Charges used",
    generation: "Prefix",
    text: "Charm Charges used",
  },
  flaskCharges: {
    ref: "#% reduced Flask Charges used",
    generation: "Prefix",
    text: "Flask Charges used",
  },
} as const;

export const MODS = {
  life: mod("Prefix", (r) => `+${ranged(r)} to maximum Life`, 10, 200),
  mana: mod("Prefix", (r) => `+${ranged(r)} to maximum Mana`, 10, 200),
  str: mod("Suffix", (r) => `+${ranged(r)} to Strength`),
  dex: mod("Suffix", (r) => `+${ranged(r)} to Dexterity`),
  int: mod("Suffix", (r) => `+${ranged(r)} to Intelligence`),
  allAttr: mod("Suffix", (r) => `+${ranged(r)} to all Attributes`),
  fireRes: mod("Suffix", (r) => `+${ranged(r)}% to Fire Resistance`),
  coldRes: mod("Suffix", (r) => `+${ranged(r)}% to Cold Resistance`),
  lightningRes: mod("Suffix", (r) => `+${ranged(r)}% to Lightning Resistance`),
  chaosRes: mod("Suffix", (r) => `+${ranged(r)}% to Chaos Resistance`),
  allEleRes: mod(
    "Suffix",
    (r) => `+${ranged(r)}% to all Elemental Resistances`,
  ),
  fireColdRes: mod(
    "Suffix",
    (r) => `+${ranged(r)}% to Fire and Cold Resistances`,
  ),
  fireChaosRes: mod(
    "Suffix",
    (r) => `+${ranged(r)}% to Fire and Chaos Resistances`,
  ),
  rarity: mod("Prefix", (r) => `${ranged(r)}% increased Rarity of Items found`),
  moveSpeed: mod("Prefix", (r) => `${ranged(r)}% increased Movement Speed`),
  spellDamage: mod("Prefix", (r) => `${ranged(r)}% increased Spell Damage`),
  physFlat: mod(
    "Prefix",
    (r) => `Adds ${ranged(r)} to ${r.value + 40} Physical Damage`,
  ),
  physIncr: mod(
    "Prefix",
    (r) => `${ranged(r)}% increased Physical Damage`,
    40,
    179,
  ),
  attackSpeed: mod(
    "Suffix",
    (r) => `${ranged(r)}% increased Attack Speed`,
    5,
    28,
  ),
  critFlat: mod("Suffix", (r) => `+${ranged(r)}% to Critical Hit Chance`, 1, 4),
  armourIncr: mod("Prefix", (r) => `${ranged(r)}% increased Armour`),
} satisfies Record<string, ModDef>;

export type ModName = keyof typeof MODS;

export interface ModInstance {
  name: ModName;
  roll: Roll;
  tier: number;
  flavor?: "Fractured" | "Desecrated" | "Crafted";
}

export function arbMod(name: ModName): fc.Arbitrary<ModInstance> {
  const { lo, hi } = MODS[name];
  return fc
    .tuple(
      fc.integer({ min: lo, max: hi }),
      fc.integer({ min: lo, max: hi }),
      fc.integer({ min: lo, max: hi }),
      fc.integer({ min: 1, max: 8 }),
    )
    .map(([a, b, c, tier]) => {
      const [min, value, max] = [a, b, c].sort((x, y) => x - y);
      return { name, tier, roll: { min, value, max } };
    });
}

export function arbMods(
  names: readonly ModName[],
  constraints: { minLength?: number; maxLength?: number } = {},
): fc.Arbitrary<ModInstance[]> {
  return fc
    .subarray([...names], constraints)
    .chain((picked) => fc.tuple(...picked.map(arbMod)));
}

export const BASES = {
  bow: { itemClass: "Bows", base: "Rider Bow" },
  crossbow: { itemClass: "Crossbows", base: "Gemini Crossbow" },
  spear: { itemClass: "Spears", base: "Spiked Spear" },
  wand: { itemClass: "Wands", base: "Withered Wand" },
  staff: { itemClass: "Staves", base: "Ashen Staff" },
  body: { itemClass: "Body Armours", base: "Soldier Cuirass" },
  focus: { itemClass: "Foci", base: "Sacred Focus" },
  ring: { itemClass: "Rings", base: "Ruby Ring" },
  amulet: { itemClass: "Amulets", base: "Gold Amulet" },
  belt: { itemClass: "Belts", base: "Utility Belt" },
  jewel: { itemClass: "Jewels", base: "Sapphire" },
  tablet: { itemClass: "Tablet", base: "Irradiated Tablet" },
  charm: { itemClass: "Charms", base: "Silver Charm" },
  flask: { itemClass: "Life Flasks", base: "Lesser Life Flask" },
  relic: { itemClass: "Relics", base: "Urn Relic" },
} as const;

export type BaseKey = keyof typeof BASES;

export type GearKey =
  | "bow"
  | "crossbow"
  | "spear"
  | "wand"
  | "body"
  | "focus"
  | "ring"
  | "amulet"
  | "belt"
  | "jewel";

const GEAR_KEYS: GearKey[] = [
  "bow",
  "crossbow",
  "spear",
  "wand",
  "body",
  "focus",
  "ring",
  "amulet",
  "belt",
  "jewel",
];

const PROPS: Partial<Record<GearKey, string[]>> = {
  bow: [
    "Physical Damage: 36-61",
    "Elemental Damage: 27-36 (fire), 9-13 (cold), 5-82 (lightning)",
    "Critical Hit Chance: 5.00%",
    "Attacks per Second: 1.20",
  ],
  crossbow: [
    "Physical Damage: 74-231 (augmented)",
    "Critical Hit Chance: 7.35% (augmented)",
    "Attacks per Second: 1.89 (augmented)",
    "Reload Time: 0.93 (augmented)",
  ],
  spear: [
    "Physical Damage: 40-70",
    "Critical Hit Chance: 6.50%",
    "Attacks per Second: 1.45",
  ],
  body: [
    "Armour: 500 (augmented)",
    "Evasion Rating: 210",
    "Energy Shield: 90",
    "Runic Ward: 120",
    "Block chance: 25%",
  ],
  focus: ["Energy Shield: 66"],
};

const ARB_SIGNED = fc.record({
  stat: fc.constantFrom(
    ...(Object.keys(SIGNED_STATS) as Array<keyof typeof SIGNED_STATS>),
  ),
  reduced: fc.boolean(),
  value: fc.integer({ min: 5, max: 40 }),
  spread: fc.integer({ min: 0, max: 10 }),
});

export interface SignedLine {
  ref: string;
  text: string;
  word: "increased" | "reduced";
  value: number;
}

export interface Gear {
  key: GearKey;
  text: string;
  mods: ModInstance[];
  signed: SignedLine[];
  sockets: number;
}

export const GEAR_MODS: ModName[] = [
  "life",
  "mana",
  "str",
  "dex",
  "int",
  "fireRes",
  "coldRes",
  "lightningRes",
  "chaosRes",
  "allEleRes",
  "fireColdRes",
  "fireChaosRes",
  "moveSpeed",
  "spellDamage",
  "physFlat",
  "physIncr",
  "critFlat",
  "armourIncr",
];

export const arbGear: fc.Arbitrary<Gear> = fc
  .record({
    key: fc.constantFrom(...GEAR_KEYS),
    rarity: fc.constantFrom("Magic" as const, "Rare" as const),
    mods: arbMods(GEAR_MODS, { maxLength: 5 }),
    signed: fc.uniqueArray(ARB_SIGNED, {
      maxLength: 2,
      selector: (s) => s.stat,
    }),
    itemLevel: fc.integer({ min: 1, max: 86 }),
    quality: fc.option(fc.integer({ min: 1, max: 30 }), { nil: undefined }),
    sockets: fc.integer({ min: 0, max: 3 }),
    flag: fc.constantFrom(undefined, "Corrupted", "Mirrored", "Sanctified"),
  })
  .map((g) => {
    const signed = g.signed.map((s) => {
      const def = SIGNED_STATS[s.stat];
      const word: SignedLine["word"] = s.reduced ? "reduced" : "increased";
      const roll = `${s.value}(${s.value}-${s.value + s.spread})`;
      return {
        ref: def.ref,
        word,
        value: s.value,
        text: `{ ${def.generation} Modifier "${s.stat}" (Tier: 3) }\n${roll}% ${word} ${def.text}`,
      };
    });
    const { itemClass, base } = BASES[g.key];
    const props = [
      ...(g.quality ? [`Quality: +${g.quality}% (augmented)`] : []),
      ...(PROPS[g.key] ?? []),
    ];
    return {
      key: g.key,
      mods: g.mods,
      signed,
      sockets: g.sockets,
      text: itemText({
        itemClass,
        base,
        rarity: g.rarity,
        name: g.rarity === "Rare" ? "Test Name" : undefined,
        props,
        sockets: g.sockets,
        itemLevel: g.itemLevel,
        mods: [...g.mods, ...signed.map((s) => s.text)],
        flags: g.flag ? [g.flag] : [],
      }),
    };
  });

export interface ItemSpec {
  itemClass: string;
  rarity: "Normal" | "Magic" | "Rare" | "Unique";
  name?: string;
  base: string;
  /** property lines of the first section, e.g. "Quality: +20% (augmented)" */
  props?: string[];
  sockets?: number;
  itemLevel?: number;
  /** whole sections placed between item level and explicit modifiers */
  before?: string[];
  mods?: Array<ModInstance | string>;
  /** single-line sections after the modifiers, e.g. "Corrupted" */
  flags?: string[];
}

export function modText(m: ModInstance | string): string {
  if (typeof m === "string") return m;
  const def = MODS[m.name];
  const flavor = m.flavor ? `${m.flavor} ` : "";
  return `{ ${flavor}${def.generation} Modifier "${m.name}" (Tier: ${m.tier}) }\n${def.line(m.roll)}`;
}

export function itemText(spec: ItemSpec): string {
  const sections = [
    [
      `Item Class: ${spec.itemClass}`,
      `Rarity: ${spec.rarity}`,
      ...(spec.name ? [spec.name] : []),
      spec.base,
    ].join("\n"),
  ];
  if (spec.props?.length) sections.push(spec.props.join("\n"));
  if (spec.sockets)
    sections.push(`Sockets: ${Array(spec.sockets).fill("S").join(" ")}`);
  if (spec.itemLevel) sections.push(`Item Level: ${spec.itemLevel}`);
  sections.push(...(spec.before ?? []));
  if (spec.mods?.length) sections.push(spec.mods.map(modText).join("\n"));
  sections.push(...(spec.flags ?? []));
  return sections.join("\n--------\n") + "\n";
}

export type PresetOptions = Parameters<typeof createPresets>[1];

export const PRESET_OPTIONS: PresetOptions = {
  league: "Standard",
  currency: null,
  listingType: undefined,
  collapseListings: "app",
  activateStockFilter: false,
  searchStatRange: 10,
  useEn: true,
  defaultAllSelected: false,
};

export function parseItem(text: string) {
  const parsed = parseClipboard(text);
  if (parsed.isErr()) throw new Error(`${parsed.error}\n${text}`);
  return parsed.value;
}

export function priceCheck(text: string, opts: Partial<PresetOptions> = {}) {
  const item = parseItem(text);
  const { presets, active } = createPresets(item, {
    ...PRESET_OPTIONS,
    ...opts,
  });
  const preset = presets.find((p) => p.id === active)!;
  return { item, presets, preset };
}

// TradeRequest is not exported by its module, so it can only be named this way
export type TradeBody = ReturnType<typeof createTradeRequest>;

export function requestFor(preset: FilterPreset, item: ParsedItem): TradeBody {
  return createTradeRequest(preset.filters, preset.stats, item);
}

/** every `{ id }` entry of every stat group, with its group */
export function statEntries(body: TradeBody) {
  return body.query.stats.flatMap((group) =>
    group.filters.map((entry) => ({ ...entry, group })),
  );
}
