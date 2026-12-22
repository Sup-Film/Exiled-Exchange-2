import { beforeAll, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import fs from "fs";
import path from "path";
import {
  CATALYST_TO_TAG,
  CATALYST_TYPES,
  CLIENT_STRINGS as _$,
  type BaseType,
} from "@/assets/data";
import { QUALITY_STATS, propAt20Quality } from "@/parser/calc-q20";
import { ItemCategory } from "@/parser/meta";
import type { ParsedItem } from "@/parser/ParsedItem";
import { createFilters } from "@/web/price-check/filters/create-item-filters";
import { __testExports } from "@/web/price-check/trade/pathofexile-trade";
import {
  LANGS,
  SEED,
  equipmentBases,
  itemText,
  itemsOf,
  loadLang,
  nameplate,
  parse,
  singleNamed,
  type Lang,
} from "./arb-parser";
import { createTestCreateOptions } from "@specs/helper";

/** Thousands separators the clients print. */
const THOUSANDS = ["", ",", ".", " ", "\u00a0", "\u202f"];

const grouped = (value: number, separator: string) =>
  String(value).replace(/\B(?=(\d{3})+$)/g, separator);

const damageRange = fc
  .tuple(fc.integer({ min: 1, max: 5000 }), fc.integer({ min: 0, max: 5000 }))
  .map(([low, spread]): [number, number] => [low, low + spread]);

describe.each(LANGS)("item property sections (%s)", (lang: Lang) => {
  const dash = lang === "cmn-Hant" ? "到" : "-";
  let bases: BaseType[];
  let bow: BaseType;
  let waystones: BaseType[];

  beforeAll(async () => {
    await loadLang(lang);
    bases = singleNamed(equipmentBases());
    bow = bases.find((b) => b.craftable!.category === ItemCategory.Bow)!;
    waystones = singleNamed(itemsOf("ITEM")).filter((i) => i.map?.tier);
  });

  it("every catalyst's quality is read on rings, amulets and jewels", () => {
    const label = _$.QUALITY.slice(0, _$.QUALITY.indexOf(":"));
    for (const category of [
      ItemCategory.Ring,
      ItemCategory.Amulet,
      ItemCategory.Jewel,
    ]) {
      const base = bases.find((b) => b.craftable!.category === category)!;
      const catalysts =
        category === ItemCategory.Jewel
          ? CATALYST_TYPES.Refined
          : CATALYST_TYPES.Normal;
      for (const { tags } of catalysts) {
        const item = parse(
          itemText(
            nameplate(_$.RARITY_RARE, "Grim Route", base.name),
            [`${label} (${CATALYST_TO_TAG[tags[1]][0]}): +40% (augmented)`],
            [`${_$.ITEM_LEVEL}80`],
          ),
        );
        expect(item).toMatchObject({
          category,
          quality: 40,
          qualityType: tags[1],
          unknownModifiers: [],
        });
      }
    }
  });

  it("weapon damage is read in full, whatever the thousands separator", async () => {
    await fc.assert(
      fc.property(
        damageRange,
        fc.array(damageRange, { minLength: 1, maxLength: 3 }),
        fc.constantFrom(...THOUSANDS),
        fc.integer({ min: 100, max: 2000 }).map((n) => n / 100),
        fc.boolean(),
        (physical, elemental, separator, speed, perElement) => {
          const print = ([low, high]: [number, number]) =>
            `${grouped(low, separator)}${dash}${grouped(high, separator)} (augmented)`;
          const item = parse(
            itemText(
              nameplate(_$.RARITY_RARE, "Grim Route", bow.name),
              [
                `${_$.PHYSICAL_DAMAGE}${print(physical)}`,
                // one combined line, or one line per element
                ...(perElement
                  ? elemental.map(
                      (range, i) =>
                        `${[_$.FIRE_DAMAGE, _$.COLD_DAMAGE, _$.LIGHTNING_DAMAGE][i]}${print(range)}`,
                    )
                  : [
                      `${_$.ELEMENTAL_DAMAGE}${elemental.map(print).join(", ")}`,
                    ]),
                `${_$.ATTACK_SPEED}${speed.toFixed(2)}`,
              ],
              [`${_$.ITEM_LEVEL}80`],
            ),
          );
          expect(item.weaponPHYSICAL).toBe((physical[0] + physical[1]) / 2);
          expect(item.weaponELEMENTAL).toBe(
            elemental.reduce((sum, [low, high]) => sum + (low + high) / 2, 0),
          );
          expect(item.weaponAS).toBeCloseTo(speed, 2);
        },
      ),
      { seed: SEED, numRuns: 40 },
    );
  });

  it("a waystone keeps exactly the properties printed on it", async () => {
    const fields = [
      ["mapRevives", "WAYSTONE_REVIVES"],
      ["mapPackSize", "WAYSTONE_PACK_SIZE"],
      ["mapMagicMonsters", "WAYSTONE_MAGIC_MONSTERS"],
      ["mapRareMonsters", "WAYSTONE_RARE_MONSTERS"],
      ["mapDropChance", "WAYSTONE_DROP_CHANCE"],
      ["mapItemRarity", "WAYSTONE_RARITY"],
      ["mapMonsterRarity", "WAYSTONE_MONSTER_RARITY"],
      ["mapEffectiveness", "WAYSTONE_EFFECTIVENESS"],
    ] as const;
    await fc.assert(
      fc.property(
        fc.constantFrom(...waystones),
        fc.shuffledSubarray([...fields], { minLength: 1 }),
        fc.integer({ min: 0, max: 300 }),
        (waystone, present, start) => {
          const item = parse(
            itemText(
              nameplate(_$.RARITY_RARE, "Grim Route", waystone.name),
              [
                `${_$.WAYSTONE_MONSTER_LEVEL}80`,
                ...present.map(
                  ([, label], i) => `${_$[label]}+${start + i}% (augmented)`,
                ),
              ],
              [`${_$.ITEM_LEVEL}80`],
            ),
          );
          expect(item.mapTier).toBe(waystone.map!.tier);
          for (const [field, label] of fields) {
            const at = present.findIndex(([, l]) => l === label);
            expect(item[field], label).toBe(at < 0 ? undefined : start + at);
          }
          expect(item.unknownModifiers).toEqual([]);
        },
      ),
      { seed: SEED, numRuns: 30 },
    );
  });
});

describe("item property sections (en)", () => {
  let bases: BaseType[];
  let baseOf: (category: ItemCategory) => BaseType;

  beforeAll(async () => {
    await loadLang("en");
    bases = equipmentBases();
    baseOf = (category) =>
      bases.find((b) => b.craftable!.category === category)!;
  });

  const rare = (base: BaseType, ...sections: string[][]) =>
    parse(
      itemText(
        nameplate(_$.RARITY_RARE, "Grim Route", base.refName),
        ...sections,
        [`${_$.ITEM_LEVEL}80`],
      ),
    );

  const normal = (base: BaseType, ...sections: string[][]) =>
    parse(
      itemText(nameplate(_$.RARITY_NORMAL, base.refName), ...sections, [
        `${_$.ITEM_LEVEL}80`,
      ]),
    );

  it("quality multiplies with % increased, and only items that can still be modified are topped up to 20", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 50, max: 3000 }),
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 1, max: 200 }),
        fc.boolean(),
        fc.constantFrom(
          [ItemCategory.Bow, _$.PHYSICAL_DAMAGE, "PHYSICAL_DAMAGE"] as const,
          [ItemCategory.Helmet, _$.ARMOUR, "ARMOUR"] as const,
        ),
        (total, quality, increased, corrupted, [category, label, stat]) => {
          const value =
            category === ItemCategory.Bow ? `${total}-${total}` : total;
          const item = rare(
            baseOf(category),
            [`Quality: +${quality}% (augmented)`, `${label}${value}`],
            [
              '{ Prefix Modifier "Seed" (Tier: 1) }',
              `${increased}% increased ${category === ItemCategory.Bow ? "Physical Damage" : "Armour"}`,
            ],
            corrupted ? ["Corrupted"] : [],
          );
          const wanted = corrupted ? quality : Math.max(20, quality);
          expect(
            propAt20Quality(total, QUALITY_STATS[stat], item).roll.value,
          ).toBeCloseTo((total / (1 + quality / 100)) * (1 + wanted / 100), 6);
        },
      ),
      { seed: SEED, numRuns: 60 },
    );
  });

  it("flasks, charms and caster weapons keep their quality and category", async () => {
    const hosts = bases.filter((b) =>
      [
        ItemCategory.Flask,
        ItemCategory.Charm,
        ItemCategory.Wand,
        ItemCategory.Sceptre,
        ItemCategory.Staff,
      ].includes(b.craftable!.category as ItemCategory),
    );
    await fc.assert(
      fc.property(
        fc.constantFrom(...hosts),
        fc.integer({ min: 1, max: 30 }),
        (base, quality) => {
          const category = base.craftable!.category;
          const consumable =
            category === ItemCategory.Flask || category === ItemCategory.Charm;
          const item = normal(base, [
            `Quality: +${quality}% (augmented)`,
            ...(consumable
              ? [
                  "Lasts 3.40 (augmented) Seconds",
                  "Consumes 20 of 60 (augmented) Charges on use",
                  "Currently has 0 Charges",
                ]
              : []),
          ]);
          expect([item.category, item.quality]).toEqual([category, quality]);
          expect(item.newMods).toEqual([]);
        },
      ),
      { seed: SEED, numRuns: 80 },
    );
  });

  it("quality of an unknown kind does not turn jewellery into a finished base", () => {
    const item = rare(baseOf(ItemCategory.Amulet), [
      "Quality (Unheard Modifiers): +20% (augmented)",
    ]);
    expect(item.quality).toBeUndefined();
    expect(item.unknownModifiers).toEqual([]);
  });

  it("property, note and help sections never turn into modifiers", async () => {
    const sections: Array<[ItemCategory, string[]]> = [
      [ItemCategory.Sceptre, ["Spirit: 100"]],
      [ItemCategory.Belt, ["Charm Slots: 2 (augmented)"]],
      [ItemCategory.Jewel, ["Radius: Small"]],
      [
        ItemCategory.Jewel,
        [
          "Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.",
        ],
      ],
      [ItemCategory.Ring, ["Fractured Item"]],
      [ItemCategory.Amulet, ["Note: ~b/o 5 exalted"]],
    ];
    await fc.assert(
      fc.property(
        fc.constantFrom(...sections),
        fc.integer({ min: 2, max: 200 }),
        ([category, section], life) => {
          const item = rare(
            baseOf(category),
            [
              '{ Prefix Modifier "Seed" (Tier: 1) }',
              `+${life} to maximum Life`,
            ],
            section,
          );
          expect(item.newMods.length).toBe(1);
          expect(item.unknownModifiers).toEqual([]);
          if (section[0].startsWith("Note:")) {
            expect(item.note).toBe("~b/o 5 exalted");
          }
        },
      ),
      { seed: SEED, numRuns: 30 },
    );
  });

  it("a base spirit value is read from a weapon that prints one", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 300 }), (spirit) => {
        const item = rare(baseOf(ItemCategory.Sceptre), [`Spirit: ${spirit}`]);
        expect(item.newMods).toEqual([]);
        expect(item.weaponSPIRIT).toBe(spirit);
      }),
      { seed: SEED, numRuns: 10 },
    );
  });

  it("state lines set their flag, tolerating trailing space on corruption", async () => {
    const flags: Array<[string, (item: ParsedItem) => unknown, unknown]> = [
      ["Corrupted", (i) => i.isCorrupted, {}],
      ["Twice Corrupted", (i) => i.isCorrupted, { twice: true }],
      ["Mirrored", (i) => i.isMirrored, true],
      ["Sanctified", (i) => i.isSanctified, true],
      ["Unmodifiable", (i) => i.isUnmodifiable, true],
    ];
    await fc.assert(
      fc.property(
        fc.constantFrom(...flags),
        fc.constantFrom("", " ", "  ", "\t"),
        ([line, read, expected], trailing) => {
          const padded = line.endsWith("Corrupted") ? line + trailing : line;
          const item = rare(baseOf(ItemCategory.Ring), [padded]);
          expect(read(item)).toEqual(expected);
        },
      ),
      { seed: SEED, numRuns: 40 },
    );
  });

  it("an exact search asks for a non-fractured item exactly when the item is not fractured", async () => {
    await fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (fractured, exact) => {
        const item = rare(baseOf(ItemCategory.Ring), [
          `{ ${fractured ? "Fractured " : ""}Prefix Modifier "Seed" (Tier: 1) }`,
          "+50 to maximum Life",
        ]);
        const filters = createFilters(item, {
          ...createTestCreateOptions(),
          exact,
        });
        expect(filters.fractured).toEqual(
          !fractured && exact ? { value: false } : undefined,
        );
      }),
      { seed: SEED, numRuns: 12 },
    );
  });

  it("stack size is read with any thousands separator; the Idol of Estazunti has none", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 99999 }),
        fc.integer({ min: 1, max: 99999 }),
        fc.constantFrom(...THOUSANDS),
        fc.constantFrom("Exalted Orb", "Idol of Estazunti"),
        (value, max, separator, name) => {
          const item = parse(
            itemText(nameplate(_$.RARITY_CURRENCY, name), [
              `Stack Size: ${grouped(value, separator)}/${grouped(max, separator)}`,
            ]),
          );
          expect(item.stackSize).toEqual(
            name === "Exalted Orb" ? { value, max } : undefined,
          );
        },
      ),
      { seed: SEED, numRuns: 40 },
    );
  });

  it("the listing tooltip names the quality kind without link markup", async () => {
    const file = path.resolve(__dirname, "../docs/fetchResponses.json");
    const listing = JSON.parse(fs.readFileSync(file, "utf8")).result[0];
    await fc.assert(
      fc.property(
        fc.constantFrom("Life", "Mana", "Attribute", "Caster", "Speed"),
        fc.integer({ min: 1, max: 30 }),
        (kind, quality) => {
          listing.item.properties = [
            {
              name: `[Quality] (${kind} Modifiers)`,
              values: [[`+${quality}%`, 1]],
              type: 6,
            },
          ];
          expect(
            __testExports.parseFetchResult(listing)!.nameBlock![0],
          ).toMatchObject({
            text: `Quality (${kind} Modifiers): {0}`,
            value: `+${quality}%`,
          });
        },
      ),
      { seed: SEED, numRuns: 15 },
    );
  });
});
