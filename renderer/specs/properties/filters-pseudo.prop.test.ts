import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { init, STATS_ITERATOR } from "@/assets/data";
import { setupTests } from "@specs/vitest.setup";
import {
  arbMods,
  itemText,
  priceCheck,
  requestFor,
  statEntries,
  type ModInstance,
  type ModName,
} from "./arb-trade";

const RUN = { seed: 20261222, numRuns: 120 };

function ring(mods: ModInstance[]) {
  return itemText({
    itemClass: "Rings",
    base: "Ruby Ring",
    rarity: "Rare",
    name: "Test Name",
    itemLevel: 80,
    mods,
  });
}

/** minimum asked for each stat id of the pseudo preset, with no search range */
function minimums(mods: ModInstance[]) {
  const { item, preset } = priceCheck(ring(mods), { searchStatRange: 0 });
  return new Map(
    statEntries(requestFor(preset, item)).map((e) => [e.id, e.value?.min]),
  );
}

function total(mods: ModInstance[], weights: Partial<Record<ModName, number>>) {
  return mods.reduce(
    (sum, m) => sum + m.roll.value * (weights[m.name] ?? 0),
    0,
  );
}

const RESISTANCE_MODS: ModName[] = [
  "fireRes",
  "coldRes",
  "lightningRes",
  "chaosRes",
  "allEleRes",
  "fireColdRes",
  "fireChaosRes",
];
const arbResistances = arbMods(RESISTANCE_MODS, { minLength: 1 });

const FIRE = { fireRes: 1, allEleRes: 1, fireColdRes: 1, fireChaosRes: 1 };
const COLD = { coldRes: 1, allEleRes: 1, fireColdRes: 1 };
const LIGHTNING = { lightningRes: 1, allEleRes: 1 };

/** a sum of zero means the pseudo stat must not be offered at all */
const offered = (sum: number) => (sum === 0 ? undefined : sum);

/** every tablet implicit that counts uses, as the game words it */
function usesStats() {
  return Array.from(STATS_ITERATOR("use remaining"))
    .filter((s) => s.trade.ids.implicit)
    .map((s) => ({
      ref: s.ref,
      line: s.matchers[0].string.replace("\n# uses remaining", ""),
    }));
}

function usesMinimum(line: string, uses: number) {
  const { item, preset } = priceCheck(
    itemText({
      itemClass: "Tablet",
      base: "Irradiated Tablet",
      rarity: "Rare",
      name: "Test Name",
      itemLevel: 80,
      mods: [`{ Implicit Modifier }\n${line}\n${uses} uses remaining`],
    }),
  );
  return statEntries(requestFor(preset, item)).find(
    (e) => e.id === "pseudo.pseudo_number_of_uses_remaining" && !e.disabled,
  )?.value?.min;
}

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("pseudo totals", () => {
  it("totals elemental resistance per element granted, never counting chaos", async () => {
    await fc.assert(
      fc.property(arbResistances, (mods) => {
        const expected = total(mods, {
          fireRes: 1,
          coldRes: 1,
          lightningRes: 1,
          allEleRes: 3,
          fireColdRes: 2,
          fireChaosRes: 1,
        });
        expect(
          minimums(mods).get("pseudo.pseudo_total_elemental_resistance"),
        ).toBe(offered(expected));
      }),
      RUN,
    );
  });

  it("totals chaos resistance from every line that grants it", async () => {
    await fc.assert(
      fc.property(arbResistances, (mods) => {
        const expected = total(mods, { chaosRes: 1, fireChaosRes: 1 });
        expect(minimums(mods).get("pseudo.pseudo_total_chaos_resistance")).toBe(
          offered(expected),
        );
      }),
      RUN,
    );
  });

  it("totals resistance to all elements as the lowest of the three elements", async () => {
    await fc.assert(
      fc.property(arbResistances, (mods) => {
        const expected = Math.min(
          total(mods, FIRE),
          total(mods, COLD),
          total(mods, LIGHTNING),
        );
        expect(
          minimums(mods).get("pseudo.pseudo_total_all_elemental_resistances"),
        ).toBe(offered(expected));
      }),
      RUN,
    );
  });

  it("adds two life per Strength and two mana per Intelligence", async () => {
    await fc.assert(
      fc.property(
        arbMods(["life", "mana", "str", "int", "dex", "allAttr"]),
        (mods) => {
          const sent = minimums(mods);
          const has = (name: ModName) => mods.some((m) => m.name === name);
          expect(sent.get("pseudo.pseudo_total_life")).toBe(
            has("life")
              ? total(mods, { life: 1, str: 2, allAttr: 2 })
              : undefined,
          );
          expect(sent.get("pseudo.pseudo_total_mana")).toBe(
            has("mana")
              ? total(mods, { mana: 1, int: 2, allAttr: 2 })
              : undefined,
          );
        },
      ),
      RUN,
    );
  });
});

describe("tablet uses", () => {
  const VAAL = "Adds Vaal Beacons to a Map \n# use remaining";

  it("searches the remaining uses of a tablet for each use-counting implicit", async () => {
    const stats = usesStats().filter((s) => s.ref !== VAAL);
    expect(stats.length).toBeGreaterThanOrEqual(7);
    await fc.assert(
      fc.property(
        fc.constantFrom(...stats),
        fc.integer({ min: 2, max: 18 }),
        (stat, uses) => {
          expect(usesMinimum(stat.line, uses)).toBe(uses);
        },
      ),
      RUN,
    );
  });

  it.fails(
    "COUNTEREXAMPLE: a tablet with 'Adds Vaal Beacons to a Map, 10 uses remaining' does not search its uses",
    () => {
      const vaal = usesStats().find((s) => s.ref === VAAL)!;
      expect(usesMinimum(vaal.line, 10)).toBe(10);
    },
  );
});
