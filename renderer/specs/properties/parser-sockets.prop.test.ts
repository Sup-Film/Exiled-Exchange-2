import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  AUGMENT_DATA_BY_TRADE_ID,
  CLIENT_STRINGS as _$,
  type BaseType,
} from "@/assets/data";
import { ItemCategory } from "@/parser/meta";
import { ModifierType } from "@/parser/modifiers";
import { AppConfig } from "@/web/Config";
import { AugmentSaveType } from "@/web/price-check/item-editor/item-editor";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import {
  SEED,
  SOCKET_CAPACITY,
  allStats,
  equipmentBases,
  itemText,
  itemsOf,
  loadLang,
  nameplate,
  parse,
  renderMatcher,
} from "./arb-parser";

describe("sockets and augments (en)", () => {
  let bases: BaseType[];
  let baseOf: (category: ItemCategory) => BaseType;
  let augmentBases: BaseType[];

  beforeAll(async () => {
    await loadLang("en");
    bases = equipmentBases();
    augmentBases = itemsOf("ITEM").filter((i) => i.augment);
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

  const lifeMod = [
    '{ Prefix Modifier "Seed" (Tier: 1) }',
    "+50 to maximum Life",
  ];

  it("socket count and capacity follow the base, the printed sockets and whether it can still be modified", async () => {
    await fc.assert(
      fc.property(
        // pick the category first so rare categories are exercised too
        fc
          .constantFrom(...new Set(bases.map((b) => b.craftable!.category)))
          .chain((category) =>
            fc.constantFrom(
              ...bases.filter((b) => b.craftable!.category === category),
            ),
          ),
        fc.option(fc.integer({ min: 1, max: 3 }), { nil: 0 }),
        fc.boolean(),
        (base, printed, corrupted) => {
          // three jewellery bases carry one socket of their own
          const capacity = [
            "Grasping Ring",
            "Corona Amulet",
            "Stalking Belt",
          ].includes(base.refName)
            ? 1
            : SOCKET_CAPACITY[base.craftable!.category];
          const item = rare(
            base,
            printed ? [`Sockets: ${Array(printed).fill("S").join(" ")}`] : [],
            lifeMod,
            corrupted ? ["Corrupted"] : [],
          );
          const sockets = item.augmentSockets;
          if (!capacity || (corrupted && !printed)) {
            expect(sockets).toBeUndefined();
            return;
          }
          expect({
            current: sockets!.current,
            normal: sockets!.normal,
            slots: sockets!.augments.length,
          }).toEqual({
            current: printed,
            normal: capacity,
            slots: corrupted ? printed : Math.max(capacity, printed),
          });
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });

  it("Darkness Enthroned has two sockets although belts have none", async () => {
    const item = parse(
      itemText(
        nameplate(_$.RARITY_UNIQUE, "Darkness Enthroned", "Fine Belt"),
        ["Sockets: S S"],
        [`${_$.ITEM_LEVEL}80`],
      ),
    );
    expect(item.augmentSockets?.normal).toBe(2);
  });

  it.fails(
    "COUNTEREXAMPLE: a mirrored item without a Sockets line is given empty sockets",
    () => {
      const item = rare(baseOf(ItemCategory.Helmet), lifeMod, ["Mirrored"]);
      expect(item.augmentSockets).toBeUndefined();
    },
  );

  it.fails(
    "COUNTEREXAMPLE: an item with no modifiers and no Sockets line gets no empty sockets",
    () => {
      const item = rare(baseOf(ItemCategory.Helmet));
      expect(item.augmentSockets?.empty).toBe(1);
    },
  );

  it.fails(
    "COUNTEREXAMPLE: a helmet's '4 to Maximum Rage' soul core is matched to a weapon rune and lost",
    () => {
      const item = rare(
        baseOf(ItemCategory.Helmet),
        ["Sockets: S"],
        ["+4 to Maximum Rage (rune)"],
      );
      expect(item.augmentSockets!.augments.map((a) => a?.refName)).toEqual([
        "Tzamoto's Soul Core of Ferocity",
      ]);
    },
  );

  it.fails(
    "COUNTEREXAMPLE: two Inspiration Runes in a helmet (30%) are read as one wand-strength rune",
    () => {
      const item = rare(
        baseOf(ItemCategory.Helmet),
        ["Sockets: S S"],
        ["30% increased Mana Regeneration Rate (rune)"],
      );
      expect(item.augmentSockets!.augments.map((a) => a?.refName)).toEqual([
        "Inspiration Rune",
        "Inspiration Rune",
      ]);
    },
  );

  it.fails(
    "COUNTEREXAMPLE: Legacy of Greymake's '50 to all Attributes' resolves to another stat id and is lost",
    () => {
      const item = rare(
        baseOf(ItemCategory.Helmet),
        ["Sockets: S"],
        ["+50 to all Attributes (rune)"],
      );
      expect(item.augmentSockets!.augments.map((a) => a?.refName)).toEqual([
        "Legacy of Greymake",
      ]);
    },
  );

  it("the augments filled in for a rune line add up to the printed number", async () => {
    const hosts = [ItemCategory.Bow, ItemCategory.Helmet, ItemCategory.Wand];
    const cases = hosts.flatMap((category) =>
      augmentBases.flatMap((augment) => {
        const effects = augment.augment!.filter(
          (e) => e.tradeId && e.categories.includes(category),
        );
        const [effect] = effects;
        return effects.length === 1 &&
          effect.values.length &&
          effect.values.every((v) => v > 0) &&
          !effect.string.startsWith("Bonded") &&
          effect.string.split("#").length - 1 === effect.values.length
          ? [{ category, augment, effect }]
          : [];
      }),
    );
    const mean = (values: number[]) =>
      values.reduce((a, b) => a + b, 0) / values.length;
    const searchable = cases.filter(({ category, effect }) => {
      const sharing = AUGMENT_DATA_BY_TRADE_ID[effect.tradeId![0]]!;
      return (
        // stats another slot's rune also grants are COUNTEREXAMPLE tests above
        sharing.every((a) => a.categories.includes(category)) &&
        // the combination search gives up past 8 candidates or 7 runes; it is
        // being replaced in the main tree, so neither limit is asserted here
        sharing.length <= 8 &&
        // resolves to another stat with the same text, COUNTEREXAMPLE above
        effect.tradeId![0] !== "rune.stat_2897413282" &&
        sharing.every((a) => mean(effect.values) * 2 < a.values[0] * 7)
      );
    });
    await fc.assert(
      fc.property(
        fc.constantFrom(...searchable),
        fc.integer({ min: 1, max: 2 }),
        ({ category, augment, effect }, copies) => {
          const line = renderMatcher(
            effect.string,
            effect.values.map((v) => v * copies),
          );
          const item = rare(
            baseOf(category),
            [`Sockets: ${Array(copies).fill("S").join(" ")}`],
            [`${line} (rune)`],
          );
          const found = item.augmentSockets!.augments.filter((a) => a !== null);
          const total = found.reduce((sum, a) => {
            const same = a.baseItem.augment!.find(
              (e) =>
                e.tradeId?.[0] === effect.tradeId![0] &&
                e.categories.includes(category),
            )!;
            return sum + mean(same.values);
          }, 0);
          const where = `${augment.refName} x${copies} on ${category}: ${line}`;
          expect(total, where).toBeCloseTo(mean(effect.values) * copies, 5);
          expect(found.length, where).toBeLessThanOrEqual(copies);
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  it("every augment line parses, alone or next to a Bonded line", async () => {
    const lines = allStats()
      .filter((stat) => stat.trade.ids?.[ModifierType.Augment])
      .flatMap((stat) => stat.matchers)
      // signed lines are a COUNTEREXAMPLE in parser-stats.prop.test.ts
      .filter((m) => !/[+-]#/.test(m.string))
      .map((m) => renderMatcher(m.string, [7, 9]));
    const bonded = lines.filter((l) => l.startsWith("Bonded"));
    await fc.assert(
      fc.property(
        fc.constantFrom(...lines),
        fc.constantFrom(...bonded),
        (line, extra) => {
          const item = rare(
            baseOf(ItemCategory.BodyArmour),
            ["Sockets: S S"],
            [`${line} (rune)`, `${extra} (rune)`],
          );
          expect(item.unknownModifiers).toEqual([]);
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });
});

describe("saved augments", () => {
  let uniques: Array<[string, string]>;
  let bases: string[];

  beforeAll(async () => {
    await loadLang("en");
    AppConfig<PriceCheckWidget>("price-check")!.savedAugments[
      AugmentSaveType.All
    ] = ["Greater Iron Rune", "Greater Iron Rune"];
    const hosts = new Map(
      equipmentBases()
        .filter((b) =>
          [ItemCategory.Bow, ItemCategory.Helmet].includes(
            b.craftable!.category as ItemCategory,
          ),
        )
        .map((b) => [b.refName, b.craftable!.category]),
    );
    bases = [...hosts.keys()];
    uniques = itemsOf("UNIQUE").flatMap((u): Array<[string, string]> =>
      u.name && hosts.has(u.unique!.base) ? [[u.name, u.unique!.base]] : [],
    );
  });

  afterAll(() => {
    AppConfig<PriceCheckWidget>("price-check")!.savedAugments[
      AugmentSaveType.All
    ] = [];
  });

  const filled = (rarity: string, name: string, base: string) =>
    parse(
      itemText(
        nameplate(rarity, name, base),
        ["Sockets: S"],
        ['{ Prefix Modifier "Seed" (Tier: 1) }', "+50 to maximum Life"],
        [`${_$.ITEM_LEVEL}80`],
      ),
    ).augmentSockets!.augments.filter((a) => a !== null).length;

  it("fill the empty sockets of a rare item", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...bases), (base) => {
        expect(filled(_$.RARITY_RARE, "Grim Route", base)).toBeGreaterThan(0);
      }),
      { seed: SEED, numRuns: 20 },
    );
  });

  it("are never put into a unique", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...uniques), ([name, base]) => {
        expect(filled(_$.RARITY_UNIQUE, name, base)).toBe(0);
      }),
      { seed: SEED, numRuns: 30 },
    );
  });
});
