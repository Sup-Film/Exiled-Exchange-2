import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import {
  init,
  ITEM_BY_REF,
  ITEMS_ITERATOR,
  resolveFirstStatRef,
} from "@/assets/data";
import { setupTests } from "@specs/vitest.setup";
import {
  BASES,
  itemText,
  priceCheck,
  requestFor,
  statEntries,
  type BaseKey,
  type ItemSpec,
} from "./arb-trade";

const RUN = { seed: 20261222, numRuns: 100 };

type Rarity = ItemSpec["rarity"];

function text(key: BaseKey, rarity: Rarity, extra: Partial<ItemSpec> = {}) {
  return itemText({
    ...BASES[key],
    rarity,
    name: rarity === "Rare" ? "Test Name" : undefined,
    itemLevel: 80,
    ...extra,
  });
}

/** the request of the preset the user sees first */
function search(itemString: string) {
  const { item, preset } = priceCheck(itemString);
  const body = requestFor(preset, item);
  const filters = body.query.filters;
  return {
    preset,
    body,
    query: body.query,
    type: filters.type_filters?.filters,
    misc: filters.misc_filters?.filters,
    equipment: filters.equipment_filters?.filters,
  };
}

const TRADE_CATEGORY: Partial<Record<BaseKey, string>> = {
  bow: "weapon.bow",
  crossbow: "weapon.crossbow",
  spear: "weapon.spear",
  wand: "weapon.wand",
  staff: "weapon.staff",
  body: "armour.chest",
  focus: "armour.focus",
  ring: "accessory.ring",
  amulet: "accessory.amulet",
  belt: "accessory.belt",
  jewel: "jewel",
};

const WEARABLE: BaseKey[] = [
  "bow",
  "crossbow",
  "spear",
  "wand",
  "staff",
  "body",
  "focus",
];
const JEWELLERY: BaseKey[] = ["ring", "amulet", "belt", "jewel"];

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("what is searched", () => {
  it("searches a unique item by its name and base type", async () => {
    const uniques = Array.from(ITEMS_ITERATOR("UNIQUE")).filter(
      (i) =>
        i.namespace === "UNIQUE" &&
        i.refName !== undefined &&
        ITEM_BY_REF("ITEM", i.unique!.base) != null,
    );
    expect(uniques.length).toBeGreaterThan(500);
    await fc.assert(
      fc.property(fc.constantFrom(...uniques), (unique) => {
        const { query, type } = search(
          itemText({
            itemClass: "Unknown",
            rarity: "Unique",
            name: unique.refName,
            base: unique.unique!.base,
            itemLevel: 80,
          }),
        );
        expect(query.name).toBe(unique.refName);
        expect(query.type).toBe(unique.unique!.base);
        expect(type?.category).toBeUndefined();
        expect(type?.rarity).toBeUndefined();
      }),
      RUN,
    );
  });

  it("searches a magic or rare item by exactly one of its base type or its category", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...WEARABLE, ...JEWELLERY),
        fc.constantFrom<Rarity>("Magic", "Rare"),
        (key, rarity) => {
          const { presets, item } = priceCheck(text(key, rarity));
          for (const preset of presets) {
            const { query } = requestFor(preset, item);
            const category =
              query.filters.type_filters?.filters.category?.option;
            expect(query.name).toBeUndefined();
            if (category === undefined) {
              expect(query.type).toBe(BASES[key].base);
            } else {
              expect(category).toBe(TRADE_CATEGORY[key]);
              expect(query.type).toBeUndefined();
            }
          }
        },
      ),
      RUN,
    );
  });

  it("searches a charm by its base type, not by the charm category", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(
          ...Array.from(ITEMS_ITERATOR('"category": "Charm"')).map(
            (i) => i.refName,
          ),
        ),
        fc.constantFrom<Rarity>("Normal", "Magic"),
        (base, rarity) => {
          const { query, type } = search(
            itemText({ itemClass: "Charms", rarity, base, itemLevel: 80 }),
          );
          expect(query.type).toBe(base);
          expect(type?.category).toBeUndefined();
        },
      ),
      RUN,
    );
  });

  it("sends which skill a '+# to Level of all X Skills' modifier is for", async () => {
    const stat = resolveFirstStatRef("# to Level of all # Skills");
    const explicitId = stat.trade.ids.explicit[0];
    // a few skill names carry two option ids; the item text cannot tell them apart
    const unambiguous = stat.matchers.filter(
      (m) => stat.matchers.filter((o) => o.string === m.string).length === 1,
    );
    expect(unambiguous.length).toBeGreaterThan(250);
    await fc.assert(
      fc.property(
        fc.constantFrom(...unambiguous),
        fc.integer({ min: 1, max: 5 }),
        (matcher, level) => {
          const { body } = search(
            text("amulet", "Rare", {
              mods: [
                `{ Suffix Modifier "x" (Tier: 1) }\n${matcher.string.replace("#", `+${level}`)}`,
              ],
            }),
          );
          const entry = statEntries(body).find((e) =>
            e.id.startsWith(explicitId),
          )!;
          expect(entry.id).toBe(`${explicitId}|${matcher.value}`);
          expect(entry.value!.min).toBeLessThanOrEqual(level);
        },
      ),
      RUN,
    );
  });

  it("asks for the option of each anointment the game data knows", async () => {
    const stat = resolveFirstStatRef("Allocates #");
    const enchantId = stat.trade.ids.enchant[0];
    await fc.assert(
      fc.property(fc.constantFrom(...stat.matchers), (matcher) => {
        const { preset, body } = search(
          text("amulet", "Rare", {
            before: [`${matcher.string} (enchant)`],
          }),
        );
        const entry = statEntries(body).find((e) =>
          e.id.startsWith(enchantId),
        )!;
        expect(entry.id).toBe(`${enchantId}|${matcher.value}`);
        expect(entry.value).toEqual({ min: undefined, max: undefined });
        const oils = preset.stats.find((s) => s.oils)!.oils!;
        for (const oil of oils) {
          expect(ITEM_BY_REF("ITEM", oil), oil).toBeDefined();
        }
      }),
      RUN,
    );
  });
});

describe("item state", () => {
  const arbState = fc.record({
    key: fc.constantFrom(...WEARABLE, ...JEWELLERY),
    rarity: fc.constantFrom<Rarity>("Normal", "Magic", "Rare"),
    corrupted: fc.boolean(),
    sanctified: fc.boolean(),
    mirrored: fc.boolean(),
  });

  it("excludes corrupted, sanctified and mirrored listings only for items that are not", async () => {
    await fc.assert(
      fc.property(arbState, (s) => {
        const flags = [
          ...(s.corrupted ? ["Corrupted"] : []),
          ...(s.mirrored ? ["Mirrored"] : []),
          ...(s.sanctified ? ["Sanctified"] : []),
        ];
        const { item, presets } = priceCheck(text(s.key, s.rarity, { flags }));
        for (const preset of presets) {
          const misc = requestFor(preset, item).query.filters.misc_filters
            ?.filters;
          expect(misc?.mirrored?.option).toBe(s.mirrored ? undefined : "false");
          // a sanctified item may be compared against anything sanctified or not
          expect(misc?.sanctified?.option).toBe(
            s.sanctified || s.corrupted ? undefined : "false",
          );
          if (s.sanctified) expect(misc?.corrupted).toBeUndefined();
          else if (!s.corrupted) expect(misc?.corrupted?.option).toBe("false");
          else expect(misc?.corrupted?.option).not.toBe("false");
        }
      }),
      RUN,
    );
  });

  it("never restricts corruption for waystones, and does for uncorrupted tablets", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 16 }),
        fc.boolean(),
        (tier, corrupted) => {
          const flags = corrupted ? ["Corrupted"] : [];
          const waystone = search(
            itemText({
              itemClass: "Waystones",
              rarity: "Rare",
              name: "Test Name",
              base: `Waystone (Tier ${tier})`,
              props: ["Monster Level: 78", "Revives Available: 2 (augmented)"],
              itemLevel: 80,
              flags,
            }),
          );
          expect(waystone.misc?.corrupted).toBeUndefined();
          expect(waystone.query.filters.map_filters?.filters.map_tier).toEqual({
            min: tier,
            max: tier,
          });
          const tablet = search(text("tablet", "Rare", { flags }));
          expect(tablet.misc?.corrupted?.option).toBe(
            corrupted ? undefined : "false",
          );
        },
      ),
      RUN,
    );
  });

  it("searches a unique with unrevealed modifiers for that many unrevealed modifiers", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 3 }),
        (prefixes, suffixes) => {
          fc.pre(prefixes + suffixes > 0);
          const veiled = (side: string) =>
            `{ ${side} Modifier "Veiled" }\nDesecrated ${side}`;
          const { misc, body } = search(
            itemText({
              itemClass: "Jewels",
              rarity: "Unique",
              name: "Heart of the Well",
              base: "Diamond",
              itemLevel: 80,
              mods: [
                ...Array<string>(prefixes).fill(veiled("Prefix")),
                ...Array<string>(suffixes).fill(veiled("Suffix")),
              ],
            }),
          );
          expect(misc?.veiled?.option).toBe("true");
          expect(statEntries(body)).toEqual([
            expect.objectContaining({
              id: "pseudo.pseudo_number_of_unrevealed_mods",
              value: { min: prefixes + suffixes, max: undefined },
              disabled: false,
            }),
          ]);
        },
      ),
      RUN,
    );
  });

  it("presets an unidentified item of any kind and searches unidentified ones", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<BaseKey>(
          ...WEARABLE,
          ...JEWELLERY,
          "tablet",
          "charm",
          "flask",
          "relic",
        ),
        fc.constantFrom<Rarity>("Magic", "Rare"),
        fc.option(fc.integer({ min: 1, max: 5 }), { nil: undefined }),
        (key, rarity, tier) => {
          const { item, presets } = priceCheck(
            itemText({
              ...BASES[key],
              rarity,
              itemLevel: 80,
              flags: [tier ? `Unidentified (Tier ${tier})` : "Unidentified"],
            }),
          );
          for (const { filters, stats, id } of presets) {
            if (filters.unidentified) filters.unidentified.disabled = false;
            if (filters.unidentifiedTier)
              filters.unidentifiedTier.disabled = false;
            const misc = requestFor({ id, filters, stats }, item).query.filters
              .misc_filters?.filters;
            expect(misc?.identified?.option).toBe(tier ? undefined : "false");
            expect(misc?.unidentified_tier?.min).toBe(tier);
          }
        },
      ),
      RUN,
    );
  });
});

describe("numeric item filters", () => {
  it("asks for quality only where it matters for the price", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<BaseKey>(...WEARABLE, ...JEWELLERY, "charm", "flask"),
        fc.constantFrom<Rarity>("Normal", "Magic", "Rare"),
        fc.integer({ min: 1, max: 30 }),
        (key, rarity, quality) => {
          let wanted: boolean;
          if (JEWELLERY.includes(key)) wanted = false;
          else if (key === "flask") wanted = quality > 20;
          else if (key === "charm")
            wanted = quality > 20 ? rarity !== "Rare" : quality >= 10;
          else wanted = quality > 20 && rarity !== "Rare";

          const { type } = search(
            text(key, rarity, {
              props: [`Quality: +${quality}% (augmented)`],
            }),
          );
          expect(type?.quality).toEqual(wanted ? { min: quality } : undefined);
        },
      ),
      RUN,
    );
  });

  it("caps the item level at 81 for wands and staves and at 82 elsewhere", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<BaseKey>(...WEARABLE, "ring", "amulet", "belt"),
        fc.integer({ min: 1, max: 86 }),
        (key, itemLevel) => {
          const cap = key === "wand" || key === "staff" ? 81 : 82;
          const { type } = search(text(key, "Normal", { itemLevel }));
          expect(type?.ilvl?.min).toBe(Math.min(itemLevel, cap));
        },
      ),
      RUN,
    );
  });

  it("asks for the augment sockets a buyer can still use, not socket-bound ones", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.constantFrom(
          undefined,
          // an ordinary rune, then Astrid's Creativity, which cannot be removed
          "14% increased Armour, Evasion and Energy Shield (rune)",
          "Can have 1 additional Crafted Modifiers (rune)",
        ),
        (sockets, rune) => {
          const { item, preset } = priceCheck(
            text("body", "Rare", {
              sockets,
              before: rune ? [rune] : [],
              flags: ["Corrupted"],
            }),
          );
          const equipment = requestFor(preset, item).query.filters
            .equipment_filters;
          expect(equipment?.filters.rune_sockets?.min).toBe(
            rune?.startsWith("Can have") ? sockets - 1 : sockets,
          );
        },
      ),
      RUN,
    );
  });

  it("searches an expedition logbook of at least its area level", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 84 }), (level) => {
        const logbook = itemText({
          itemClass: "Expedition Logbooks",
          rarity: "Normal",
          base: "Expedition Logbook",
          props: [`Area Level: ${level}`],
          itemLevel: level,
        });
        const { item, preset } = priceCheck(logbook);
        const sent = () =>
          requestFor(preset, item).query.filters.misc_filters?.filters
            .area_level;
        expect(sent()).toEqual({ min: level });
        preset.filters.areaLevel!.disabled = true;
        expect(sent()).toBeUndefined();
      }),
      RUN,
    );
  });
});
