import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { init, ITEMS_ITERATOR, resolveFirstStatRef } from "@/assets/data";
import {
  FilterTag,
  ItemHasEmptyModifier,
  ItemIsElementalModifier,
  INTERNAL_TRADE_IDS,
} from "@/web/price-check/filters/interfaces";
import { setupTests } from "@specs/vitest.setup";
import {
  arbMods,
  BASES,
  GEAR_MODS,
  itemText,
  priceCheck,
  requestFor,
  statEntries,
  type BaseKey,
  type ItemSpec,
  type ModInstance,
  type ModName,
} from "./arb-trade";

const RUN = { seed: 20261222, numRuns: 80 };

function rare(key: BaseKey, extra: Partial<ItemSpec>) {
  return itemText({
    ...BASES[key],
    rarity: "Rare",
    name: "Test Name",
    itemLevel: 82,
    ...extra,
  });
}

/** ids the site would actually filter on */
function activeIds(
  preset: ReturnType<typeof priceCheck>["preset"],
  item: ReturnType<typeof priceCheck>["item"],
) {
  return statEntries(requestFor(preset, item))
    .filter((e) => !e.disabled && !e.group.disabled)
    .map((e) => e.id);
}

const statId = (ref: string, type: string) =>
  resolveFirstStatRef(ref)!.trade.ids[type][0];

/** mods that stay as their own stat in an exact search, with their ref */
const EXACT_MODS: Partial<Record<ModName, string>> = {
  life: "# to maximum Life",
  mana: "# to maximum Mana",
  str: "# to Strength",
  dex: "# to Dexterity",
  int: "# to Intelligence",
  fireRes: "#% to Fire Resistance",
  coldRes: "#% to Cold Resistance",
  lightningRes: "#% to Lightning Resistance",
  chaosRes: "#% to Chaos Resistance",
  rarity: "#% increased Rarity of Items found",
  spellDamage: "#% increased Spell Damage",
};
const EXACT_NAMES = Object.keys(EXACT_MODS) as ModName[];
const explicitId = (m: ModInstance) => statId(EXACT_MODS[m.name]!, "explicit");

/** explicit modifiers a tablet can roll, with the stat each one is */
const TABLET_MODS = [
  ["7(4-10)% increased Pack Size in Map", "#% increased Pack Size in Map"],
  ["16(5-30)% increased Magic Monsters", "Map has #% increased Magic Monsters"],
  [
    "12(5-20)% increased Rarity of Items found",
    "#% increased Rarity of Items found in Map",
  ],
  [
    "3(2-6)% increased Quantity of Waystones found in Map",
    "#% increased Quantity of Waystones found in Map",
  ],
  [
    "9(5-15)% increased number of Rare Monsters",
    "Map has #% increased number of Rare Monsters",
  ],
] as const;
const arbTabletMods = fc.subarray([...TABLET_MODS], { minLength: 1 });
const tabletMod = ([line]: (typeof TABLET_MODS)[number]) =>
  `{ Prefix Modifier "x" (Tier: 1) }\n${line}`;

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("exact and base item presets", () => {
  it("selects only the fractured modifier of a fractured base", async () => {
    await fc.assert(
      fc.property(
        arbMods(EXACT_NAMES, { minLength: 2, maxLength: 5 }),
        fc.constantFrom<BaseKey>("ring", "amulet", "wand"),
        ([first, ...others], key) => {
          const { item, presets } = priceCheck(
            rare(key, {
              mods: [{ ...first, flavor: "Fractured" }, ...others],
              flags: ["Fractured Item"],
            }),
          );
          const base = presets.find(
            (p) => p.id === "filters.preset_base_item",
          )!;
          const active = activeIds(base, item);
          expect(active).toContain(
            statId(EXACT_MODS[first.name]!, "fractured"),
          );
          for (const other of others) {
            expect(active).not.toContain(explicitId(other));
          }
        },
      ),
      RUN,
    );
  });

  it("selects every explicit modifier of a tablet and never its implicit", async () => {
    await fc.assert(
      fc.property(
        arbTabletMods,
        fc.boolean(),
        fc.constantFrom("Adds Abysses to a Map", "Adds Vaal Beacons to a Map"),
        (mods, corrupted, implicit) => {
          const { item, preset } = priceCheck(
            rare("tablet", {
              mods: [
                `{ Implicit Modifier }\n${implicit}\n10 uses remaining`,
                ...mods.map(tabletMod),
              ],
              flags: corrupted ? ["Corrupted"] : [],
            }),
          );
          const active = activeIds(preset, item).filter(
            (id) => !id.startsWith("pseudo.pseudo_number_of_"),
          );
          expect(active.sort()).toEqual(
            mods.map(([, ref]) => statId(ref, "explicit")).sort(),
          );
        },
      ),
      // five modifiers, corrupted: the reported shape
      { ...RUN, examples: [[[...TABLET_MODS], true, "Adds Abysses to a Map"]] },
    );
  });

  it("offers desecrated and crafted modifiers under their own stat ids", async () => {
    await fc.assert(
      fc.property(
        arbMods(EXACT_NAMES, { minLength: 2, maxLength: 4 }),
        fc.constantFrom("Desecrated" as const, "Crafted" as const),
        ([special, ...others], flavor) => {
          const { item, presets } = priceCheck(
            rare("ring", { mods: [{ ...special, flavor }, ...others] }),
          );
          const id = statId(EXACT_MODS[special.name]!, flavor.toLowerCase());
          const base = presets.find(
            (p) => p.id === "filters.preset_base_item",
          )!;
          expect(
            statEntries(requestFor(base, item)).map((e) => e.id),
          ).toContain(id);
          // the pseudo preset keeps it apart too, hidden as a crafting mod
          const pseudo = presets.find((p) => p.id === "filters.preset_pseudo")!;
          const own = pseudo.stats.filter((s) => s.tradeId.includes(id));
          expect(own.map((s) => s.hidden)).toEqual([
            "filters.hide_for_crafting",
          ]);
        },
      ),
      RUN,
    );
  });

  it("asks for the skill a sceptre grants at its level", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.constantFrom<ItemSpec["rarity"]>("Normal", "Magic", "Rare"),
        (level, rarity) => {
          const { item, presets } = priceCheck(
            itemText({
              itemClass: "Sceptres",
              rarity,
              name: rarity === "Rare" ? "Test Name" : undefined,
              base: "Shrine Sceptre",
              itemLevel: 80,
              before: [`Grants Skill: Level ${level} Purity of Lightning`],
            }),
          );
          for (const preset of presets) {
            const skill = statEntries(requestFor(preset, item)).find(
              (e) => e.id === "skill.purity_of_lightning",
            );
            expect(skill?.value?.min).toBe(level);
          }
        },
      ),
      RUN,
    );
  });

  it("asks for the sanctum modifiers of a relic", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(
          ...Array.from(ITEMS_ITERATOR('"category": "Relic"')).map(
            (i) => i.refName,
          ),
        ),
        fc.constantFrom("Magic" as const, "Rare" as const),
        fc.integer({ min: 5, max: 20 }),
        (base, rarity, value) => {
          const { item, preset } = priceCheck(
            itemText({
              itemClass: "Relics",
              rarity,
              name: rarity === "Rare" ? "Test Name" : undefined,
              base,
              itemLevel: 80,
              mods: [
                `{ Prefix Modifier "x" (Tier: 1) }\n${value}(5-20)% increased maximum Honour`,
              ],
            }),
          );
          expect(activeIds(preset, item)).toContain(
            statId("#% increased maximum Honour", "sanctum"),
          );
        },
      ),
      RUN,
    );
  });

  it("lists the uses and modifiers of a unique tablet", async () => {
    const tablets = Array.from(ITEMS_ITERATOR("UNIQUE")).filter((i) =>
      i.unique?.base.endsWith(" Tablet"),
    );
    await fc.assert(
      fc.property(
        fc.constantFrom(...tablets),
        arbTabletMods,
        fc.integer({ min: 2, max: 18 }),
        (tablet, mods, uses) => {
          const { item, preset } = priceCheck(
            itemText({
              itemClass: "Tablet",
              rarity: "Unique",
              name: tablet.refName,
              base: tablet.unique!.base,
              itemLevel: 80,
              mods: [
                `{ Implicit Modifier }\nAdds Abysses to a Map\n${uses} uses remaining`,
                ...mods.map(([line]) => `{ Unique Modifier }\n${line}`),
              ],
            }),
          );
          const offered = preset.stats.flatMap((s) => s.tradeId);
          for (const [, ref] of mods) {
            expect(offered).toContain(statId(ref, "explicit"));
          }
          const usesFilter = preset.stats.find(
            (s) => s.statRef === "# uses remaining",
          )!;
          expect(usesFilter.hidden).toBeUndefined();
          usesFilter.disabled = false;
          expect(activeIds(preset, item)).toContain(
            "pseudo.pseudo_number_of_uses_remaining",
          );
        },
      ),
      RUN,
    );
  });
});

describe("values of single stats", () => {
  it("asks for the exact number of a stat that is not better higher or lower", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 79, max: 30977 }),
        fc.constantFrom("Amanamu", "Kulemak", "Kurgal", "Tecrod", "Ulaman"),
        fc.integer({ min: 0, max: 30 }),
        (seed, leader, searchStatRange) => {
          const { item, preset } = priceCheck(
            itemText({
              itemClass: "Jewels",
              rarity: "Unique",
              name: "Undying Hate",
              base: "Timeless Jewel",
              itemLevel: 80,
              mods: [
                `{ Unique Modifier }\nGlorifying the defilement of ${seed}(79-30977) souls in tribute to ${leader}(Amanamu-Ulaman)\nPassives in radius are Conquered by the Abyssals\nDesecration makes this item unstable`,
              ],
            }),
            { searchStatRange },
          );
          preset.stats.forEach((s) => (s.disabled = false));
          const entry = statEntries(requestFor(preset, item)).find((e) =>
            e.id.startsWith("explicit.stat_3418580811"),
          )!;
          expect(entry.value).toEqual({ min: seed, max: seed });
        },
      ),
      RUN,
    );
  });

  it("asks for every charm slot a belt has, whatever the search range", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.constantFrom("Magic" as const, "Rare" as const),
        fc.integer({ min: 1, max: 30 }),
        (slots, rarity, searchStatRange) => {
          const { item, presets } = priceCheck(
            itemText({
              itemClass: "Belts",
              rarity,
              name: rarity === "Rare" ? "Test Name" : undefined,
              base: "Utility Belt",
              itemLevel: 82,
              mods: [
                `{ Implicit Modifier — Charm }\nHas ${slots}(1-3) Charm Slots`,
              ],
            }),
            { searchStatRange },
          );
          for (const preset of presets) {
            const entry = statEntries(requestFor(preset, item)).find(
              (e) => e.id === "implicit.stat_1416292992",
            );
            expect(entry?.value?.min).toBe(slots);
          }
        },
      ),
      RUN,
    );
  });

  it("keeps the hundredths of a weapon's critical hit chance and credits its modifier", async () => {
    await fc.assert(
      fc.property(
        // values that float truncation shifts are the counterexample below
        fc
          .integer({ min: 500, max: 999 })
          .filter((n) => Math.trunc((n / 100) * 100) === n),
        fc.integer({ min: 101, max: 449 }),
        (totalCrit, flatCrit) => {
          const crit = totalCrit / 100;
          const { item, preset, filter } = critCheck(crit, flatCrit / 100);
          expect(filter.roll!.value).toBe(crit);
          expect(filter.sources.map((s) => s.modifier.info.tier)).toEqual([2]);
          const min = critMin(preset, item);
          expect(min).toBeLessThanOrEqual(crit);
          // at most 10% of the modifier's own roll range below the item
          expect(min).toBeGreaterThanOrEqual(crit - 0.45);
          expect(Math.round(min * 100) / 100).toBe(min);
        },
      ),
      RUN,
    );
  });

  it.fails(
    "COUNTEREXAMPLE: a weapon with 5.10% critical hit chance shows and searches 5.09%",
    () => {
      const { item, preset, filter } = critCheck(5.1, 1.01, 0);
      expect([filter.roll!.value, critMin(preset, item)]).toEqual([5.1, 5.1]);
    },
  );

  it("offers each element of a weapon's elemental damage under its own key", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 200 }),
        fc.integer({ min: 20, max: 200 }),
        fc.integer({ min: 20, max: 200 }),
        (fire, cold, lightning) => {
          const adds = (element: string, mid: number) =>
            `{ Prefix Modifier "x" (Tier: 1) }\nAdds ${mid - 10}(1-300) to ${mid + 10}(1-300) ${element} Damage`;
          const { preset } = priceCheck(
            itemText({
              ...BASES.bow,
              rarity: "Rare",
              name: "Test Name",
              props: [
                "Physical Damage: 36-61",
                `Elemental Damage: ${fire - 10}-${fire + 10} (fire), ${cold - 10}-${cold + 10} (cold), ${lightning - 10}-${lightning + 10} (lightning)`,
                "Attacks per Second: 1.00",
              ],
              itemLevel: 82,
              mods: [
                adds("Fire", fire),
                adds("Cold", cold),
                adds("Lightning", lightning),
              ],
            }),
          );
          const filter = preset.stats.find(
            (s) => s.tradeId[0] === "item.elemental_dps",
          )!;
          const info = filter.additionalInfo!.elementalInfo!;
          // FilterModifierItemIsElemental.vue looks these names up
          expect(info["item.has_elemental_fire_affix"].value).toBe(fire);
          expect(info["item.has_elemental_cold_affix"].value).toBe(cold);
          expect(info["item.has_elemental_lightning_affix"].value).toBe(
            lightning,
          );
          expect(INTERNAL_TRADE_IDS[12 + ItemIsElementalModifier.Fire]).toBe(
            "item.has_elemental_fire_affix",
          );
        },
      ),
      RUN,
    );
  });

  it("keeps totals that come from an enchant visible on a unique", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 5, max: 40 }), (value) => {
        const { preset } = priceCheck(
          itemText({
            itemClass: "Rings",
            rarity: "Unique",
            name: "Blistering Bond",
            base: "Ruby Ring",
            itemLevel: 80,
            before: [`+${value}% to Chaos Resistance (enchant)`],
          }),
        );
        const chaos = preset.stats.find((s) =>
          s.tradeId.includes("pseudo.pseudo_total_chaos_resistance"),
        )!;
        expect(chaos.hidden).toBeUndefined();
      }),
      RUN,
    );
  });

  it("marks an implicit a Runemastered unique does not always have as a variant", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 5, max: 30 }), (value) => {
        const { preset } = priceCheck(
          itemText({
            itemClass: "Body Armours",
            rarity: "Unique",
            name: "Loreweave",
            base: "Runemastered Ornate Ringmail",
            itemLevel: 80,
            mods: [
              `{ Implicit Modifier }\n+${value}(5-30)% to Chaos Resistance`,
              `{ Unique Modifier }\n${value}(5-30)% increased Cast Speed`,
            ],
          }),
        );
        const implicit = preset.stats.find((s) =>
          s.sources.some((src) => src.modifier.info.type === "implicit"),
        )!;
        expect(implicit.tag).toBe(FilterTag.Variant);
      }),
      RUN,
    );
  });
});

describe("open modifier slots", () => {
  const PREFIXES: ModName[] = ["life", "mana", "spellDamage"];
  const SUFFIXES: ModName[] = ["str", "dex", "int"];
  const EMPTY_ID = {
    [ItemHasEmptyModifier.Any]: "pseudo.pseudo_number_of_empty_affix_mods",
    [ItemHasEmptyModifier.Prefix]: "pseudo.pseudo_number_of_empty_prefix_mods",
    [ItemHasEmptyModifier.Suffix]: "pseudo.pseudo_number_of_empty_suffix_mods",
  };

  it("asks for exactly as many open slots as the item has left", async () => {
    await fc.assert(
      fc.property(
        fc
          .record({
            key: fc.constantFrom<BaseKey>("ring", "body", "jewel", "tablet"),
            rarity: fc.constantFrom("Magic" as const, "Rare" as const),
          })
          .chain(({ key, rarity }) => {
            const perSide =
              rarity === "Magic"
                ? 1
                : key === "jewel" || key === "tablet"
                  ? 2
                  : 3;
            return fc.record({
              key: fc.constant(key),
              rarity: fc.constant(rarity),
              perSide: fc.constant(perSide),
              prefixes: arbMods(PREFIXES, { maxLength: perSide }),
              suffixes: arbMods(SUFFIXES, { maxLength: perSide }),
            });
          }),
        ({ key, rarity, perSide, prefixes, suffixes }) => {
          const used = prefixes.length + suffixes.length;
          fc.pre(used > 0);
          const { item, presets } = priceCheck(
            rare(key, {
              rarity,
              name: rarity === "Rare" ? "Test Name" : undefined,
              mods: [...prefixes, ...suffixes],
            }),
          );
          const open = {
            [ItemHasEmptyModifier.Any]: 2 * perSide - used,
            [ItemHasEmptyModifier.Prefix]: perSide - prefixes.length,
            [ItemHasEmptyModifier.Suffix]: perSide - suffixes.length,
          };
          for (const preset of presets) {
            const filter = preset.stats.find(
              (s) => s.tradeId[0] === "item.has_empty_modifier",
            );
            if (open[ItemHasEmptyModifier.Any] === 0) {
              expect(filter).toBeUndefined();
              continue;
            }
            // tablets' exact preset is the only one, and offers it too
            expect(filter!.additionalInfo!.emptyModifierInfo).toEqual(open);
            filter!.disabled = false;
            const kind = filter!.option!.value as ItemHasEmptyModifier;
            expect(open[kind]).toBeGreaterThan(0);
            const group = requestFor(preset, item).query.stats.find(
              (g) => g.type === "count",
            )!;
            expect(group.filters).toEqual([
              {
                id: EMPTY_ID[kind],
                value: { min: open[kind], max: undefined },
                disabled: false,
              },
            ]);
          }
        },
      ),
      RUN,
    );
  });

  it("counts a magic item's missing side as its one open slot", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...GEAR_MODS.filter((m) => PREFIXES.includes(m))),
        (name) => {
          const { presets } = priceCheck(
            rare("ring", {
              rarity: "Magic",
              name: undefined,
              mods: [{ name, tier: 1, roll: { min: 10, value: 20, max: 30 } }],
            }),
          );
          const filter = presets[0].stats.find(
            (s) => s.tradeId[0] === "item.has_empty_modifier",
          )!;
          expect(filter.option!.value).toBe(ItemHasEmptyModifier.Suffix);
        },
      ),
      RUN,
    );
  });
});

function critCheck(crit: number, flat: number, searchStatRange = 10) {
  const checked = priceCheck(
    itemText({
      ...BASES.bow,
      rarity: "Rare",
      name: "Test Name",
      props: [
        "Physical Damage: 36-61",
        `Critical Hit Chance: ${crit.toFixed(2)}% (augmented)`,
        "Attacks per Second: 1.20",
      ],
      itemLevel: 82,
      mods: [
        `{ Suffix Modifier "of Testing" (Tier: 2) — Attack }\n+${flat.toFixed(2)}(1.01-4.49)% to Critical Hit Chance`,
      ],
    }),
    { searchStatRange },
  );
  const filter = checked.preset.stats.find(
    (s) => s.tradeId[0] === "item.crit",
  )!;
  return { ...checked, filter };
}

function critMin(
  preset: ReturnType<typeof priceCheck>["preset"],
  item: ReturnType<typeof priceCheck>["item"],
) {
  preset.stats.find((s) => s.tradeId[0] === "item.crit")!.disabled = false;
  return requestFor(preset, item).query.filters.equipment_filters!.filters.crit!
    .min!;
}
