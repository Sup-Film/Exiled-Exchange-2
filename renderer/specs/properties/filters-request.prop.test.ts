import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { init, resolveFirstStatRef } from "@/assets/data";
import type { StatFilter } from "@/web/price-check/filters/interfaces";
import { setupTests } from "@specs/vitest.setup";
import { Mageblood } from "@specs/Parser/items";
import {
  arbGear,
  parseItem,
  priceCheck,
  requestFor,
  statEntries,
  type TradeBody,
} from "./arb-trade";

const RUN = { seed: 20261222, numRuns: 80 };

/** trade site keys of the equipment filters, per property filter */
const EQUIPMENT_KEY: Record<string, string> = {
  "item.armour": "ar",
  "item.evasion_rating": "ev",
  "item.energy_shield": "es",
  "item.runic_ward": "ward",
  "item.block": "block",
  "item.total_dps": "dps",
  "item.physical_dps": "pdps",
  "item.elemental_dps": "edps",
  "item.crit": "crit",
  "item.aps": "aps",
  "item.spirit": "spirit",
  "item.reload_time": "reload_time",
};

const EMPTY_MOD_ID = [
  "pseudo.pseudo_number_of_empty_affix_mods",
  "pseudo.pseudo_number_of_empty_prefix_mods",
  "pseudo.pseudo_number_of_empty_suffix_mods",
];

const arbToggles = fc.array(fc.boolean(), { minLength: 30, maxLength: 30 });

function toggle(stats: StatFilter[], toggles: boolean[]) {
  stats.forEach((stat, i) => {
    stat.disabled = toggles[i % toggles.length];
  });
}

/** filter groups of the request body, e.g. equipment_filters -> its filters */
function group(body: TradeBody, name: string): Record<string, unknown> {
  const filters = body.query.filters as Record<
    string,
    { filters: Record<string, unknown> } | undefined
  >;
  return filters[name]?.filters ?? {};
}

function ranges(value: unknown, path = "query"): Array<[string, object]> {
  if (value === null || typeof value !== "object") return [];
  const own: Array<[string, object]> =
    "min" in value || "max" in value ? [[path, value]] : [];
  return own.concat(
    Object.entries(value).flatMap(([k, v]) => ranges(v, `${path}.${k}`)),
  );
}

function badLeaves(value: unknown, path = "query"): string[] {
  if (value === null || Number.isNaN(value)) return [`${path}=${value}`];
  if (typeof value === "string" && /undefined|NaN|null/.test(value))
    return [`${path}=${value}`];
  if (typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) =>
    badLeaves(v, `${path}.${k}`),
  );
}

/** the trade site's own stat catalogue: values are relative to this wording */
const catalogue: {
  result: Array<{ entries: Array<{ id: string; text: string }> }>;
} = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../data/stats.json"), "utf8"),
);
const TRADE_TEXT = new Map(
  catalogue.result.flatMap((g) =>
    g.entries.map((e) => [e.id, e.text] as const),
  ),
);

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("createTradeRequest over generated items", () => {
  it("asks for a range that the item's own roll satisfies, reduced lines included", async () => {
    await fc.assert(
      fc.property(
        arbGear,
        fc.integer({ min: 0, max: 30 }),
        (gear, searchStatRange) => {
          const { item, presets } = priceCheck(gear.text, { searchStatRange });
          let checked = 0;
          for (const preset of presets) {
            const entries = statEntries(requestFor(preset, item));
            for (const line of gear.signed) {
              const id = resolveFirstStatRef(line.ref)!.trade.ids.explicit[0];
              const tradeWord = TRADE_TEXT.get(id)!.includes(" reduced ")
                ? "reduced"
                : "increased";
              const tradeValue =
                line.word === tradeWord ? line.value : -line.value;
              for (const entry of entries.filter((e) => e.id === id)) {
                checked += 1;
                const { min, max } = entry.value!;
                if (min !== undefined)
                  expect(min).toBeLessThanOrEqual(tradeValue);
                if (max !== undefined)
                  expect(max).toBeGreaterThanOrEqual(tradeValue);
                expect([min, max]).not.toEqual([undefined, undefined]);
              }
            }
          }
          expect(checked).toBeGreaterThanOrEqual(gear.signed.length);
        },
      ),
      RUN,
    );
  });

  it("keeps exactly the enabled stat filters active in the request", async () => {
    await fc.assert(
      fc.property(arbGear, arbToggles, (gear, toggles) => {
        const { item, presets } = priceCheck(gear.text);
        for (const preset of presets) {
          toggle(preset.stats, toggles);
          const expected = preset.stats
            .filter((s) => !s.disabled)
            .flatMap((s) => {
              if (s.tradeId[0] === "item.has_empty_modifier")
                return [EMPTY_MOD_ID[s.option!.value]];
              if (s.tradeId[0].startsWith("item.")) return [];
              return s.tradeId.map((id) =>
                s.option ? `${id}|${s.option.value}` : id,
              );
            });
          const body = requestFor(preset, item);
          const active = statEntries(body)
            .filter((e) => !e.disabled && !e.group.disabled)
            .map((e) => e.id);
          expect(active.sort()).toEqual(expected.sort());
        }
      }),
      RUN,
    );
  });

  it("sends an equipment property minimum exactly when its filter is enabled", async () => {
    await fc.assert(
      fc.property(arbGear, arbToggles, (gear, toggles) => {
        const { item, preset } = priceCheck(gear.text);
        toggle(preset.stats, toggles);
        const equipment = group(requestFor(preset, item), "equipment_filters");
        for (const stat of preset.stats) {
          const key = EQUIPMENT_KEY[stat.tradeId[0]];
          if (!key) continue;
          if (stat.disabled) {
            expect(equipment).not.toHaveProperty(key);
          } else {
            expect(equipment).toHaveProperty(`${key}.min`, stat.roll!.min);
          }
        }
        const allowed = preset.stats.flatMap(
          (s) => EQUIPMENT_KEY[s.tradeId[0]] ?? [],
        );
        expect(Object.keys(equipment)).toEqual(
          expect.not.arrayContaining(
            Object.values(EQUIPMENT_KEY).filter((k) => !allowed.includes(k)),
          ),
        );
      }),
      RUN,
    );
  });

  it("sends an item-level filter exactly when it is enabled", async () => {
    await fc.assert(
      fc.property(
        arbGear,
        fc.record({
          quality: fc.boolean(),
          itemLevel: fc.boolean(),
          augmentSockets: fc.boolean(),
        }),
        (gear, disabled) => {
          const { item, presets } = priceCheck(gear.text);
          for (const { filters, stats } of presets) {
            if (filters.quality) filters.quality.disabled = disabled.quality;
            if (filters.itemLevel)
              filters.itemLevel.disabled = disabled.itemLevel;
            if (filters.augmentSockets)
              filters.augmentSockets.disabled = disabled.augmentSockets;
            const body = requestFor({ id: "", filters, stats }, item);
            const type = group(body, "type_filters");
            const equipment = group(body, "equipment_filters");
            const sent = (value: number | undefined) =>
              value === undefined ? undefined : { min: value };
            const enabled = (f?: { value: number; disabled: boolean }) =>
              f && !f.disabled ? f.value : undefined;
            expect(type.quality).toEqual(sent(enabled(filters.quality)));
            expect(type.ilvl).toEqual(sent(enabled(filters.itemLevel)));
            expect(equipment.rune_sockets).toEqual(
              sent(enabled(filters.augmentSockets)),
            );
          }
        },
      ),
      RUN,
    );
  });

  it("never sends NaN or null, and never a minimum above the maximum", async () => {
    await fc.assert(
      fc.property(arbGear, arbToggles, (gear, toggles) => {
        const { item, presets } = priceCheck(gear.text);
        for (const preset of presets) {
          toggle(preset.stats, toggles);
          const body = requestFor(preset, item);
          expect(badLeaves(body.query)).toEqual([]);
          expect(badLeaves(JSON.parse(JSON.stringify(body.query)))).toEqual([]);
          const inverted = ranges(body.query).filter(([, range]) => {
            const { min, max } = range as { min?: number; max?: number };
            return min !== undefined && max !== undefined && min > max;
          });
          expect(inverted).toEqual([]);
        }
      }),
      RUN,
    );
  });

  it("builds presets without changing the parsed item and repeats the same request", async () => {
    await fc.assert(
      fc.property(arbGear, (gear) => {
        const pristine = parseItem(gear.text);
        const { item, presets } = priceCheck(gear.text);
        expect(item).toEqual(pristine);
        for (const preset of presets) {
          expect(requestFor(preset, item)).toEqual(requestFor(preset, item));
        }
      }),
      RUN,
    );
  });

  it("builds Mageblood presets without touching the item's stat sources", () => {
    const pristine = parseItem(Mageblood.rawText);
    const { item } = priceCheck(Mageblood.rawText);
    expect(item.statsByType).toEqual(pristine.statsByType);
  });

  const fourGold = Mageblood.rawText.replace(
    /Legacy of (Silver|Quicksilver|Jade)/g,
    "Legacy of Gold",
  );

  it("asks for four copies of any legacy when the only known one is unticked", () => {
    const { item, preset } = priceCheck(fourGold);
    const duplicates = preset.stats.find((s) =>
      s.tradeId.includes("item.duplicates"),
    )!;
    expect(duplicates.roll!.min).toBe(3);
    for (const stat of preset.stats)
      stat.disabled = stat.statRef.startsWith("Legacy of");

    const count = requestFor(preset, item).query.stats.find(
      (g) => g.type === "count",
    )!;
    expect(count.value).toEqual({ min: 1 });
    expect(count.filters.length).toBeGreaterThan(4);
    expect(count.filters.every((f) => f.value?.min === 4)).toBe(true);
  });

  it("treats an emptied duplicates box as the item's own count", () => {
    const { item, preset } = priceCheck(fourGold);
    const expected = requestFor(preset, item);
    const duplicates = preset.stats.find((s) =>
      s.tradeId.includes("item.duplicates"),
    )!;
    duplicates.roll!.min = "";
    expect(requestFor(preset, item)).toEqual(expected);
  });

  it("carries the chosen listing type, currency, age and collapsing into the query", async () => {
    await fc.assert(
      fc.property(
        arbGear,
        fc.record({
          listingType: fc.constantFrom(
            "securable" as const,
            "any" as const,
            "online" as const,
            "available" as const,
            "onlineleague" as const,
          ),
          currency: fc.constantFrom(null, "exalted", "divine"),
          listed: fc.constantFrom(null, "1day", "2months"),
          collapseListings: fc.constantFrom("app" as const, "api" as const),
        }),
        (gear, trade) => {
          const { item, preset } = priceCheck(gear.text, {
            listingType: trade.listingType,
            currency: trade.currency,
            collapseListings: trade.collapseListings,
          });
          preset.filters.trade.listed = trade.listed;
          const body = requestFor(preset, item);
          // "onlineleague" is not a trade2 status
          expect(body.query.status.option).toBe(
            trade.listingType === "onlineleague"
              ? "securable"
              : trade.listingType,
          );
          const sent = group(body, "trade_filters");
          expect(sent.price).toEqual(
            trade.currency ? { option: trade.currency } : undefined,
          );
          expect(sent.indexed).toEqual(
            trade.listed ? { option: trade.listed } : undefined,
          );
          expect(sent.collapse).toEqual(
            trade.collapseListings === "api" ? { option: "true" } : undefined,
          );
        },
      ),
      RUN,
    );
  });
});
