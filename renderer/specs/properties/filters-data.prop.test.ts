import * as fc from "fast-check";
import { beforeAll, describe, expect, it, vi } from "vitest";
import fs from "fs";
import path from "path";
import {
  AUGMENT_DATA_BY_AUGMENT,
  init,
  ITEM_BY_REF,
  ITEMS_ITERATOR,
  loadForLang,
} from "@/assets/data";
import { loadClientStrings } from "@/assets/client-string-loader";
import { Host } from "@/web/background/IPC";
import { ItemCategory } from "@/parser";
import {
  handleApplyItemEdits,
  handleRemoveItemEdits,
} from "@/web/price-check/filters/fill-augments";
import type { StatFilter } from "@/web/price-check/filters/interfaces";
import { setupTests } from "@specs/vitest.setup";
import { BASES, itemText, priceCheck, requestFor } from "./arb-trade";

// a trade site that never answers
vi.mock("@/web/background/IPC", () => ({
  Host: { proxy: vi.fn(() => Promise.withResolvers<never>().promise) },
}));

const RUN = { seed: 20261222, numRuns: 40 };
const PUBLIC = path.resolve(__dirname, "../../public");
const LANGUAGES = [
  "cmn-Hant",
  "de",
  "en",
  "es",
  "fr",
  "ja",
  "ko",
  "pt",
  "ru",
  "th",
] as const;

beforeAll(async () => {
  setupTests();
  // waiting for the never-answered download here times the file out
  await init("en");
}, 5000);

describe("data loading", () => {
  it("is ready while the trade site has not answered", () => {
    expect(Host.proxy).toHaveBeenCalledWith(
      expect.stringContaining("api/trade2/data/stats"),
      expect.anything(),
    );
    expect(ITEM_BY_REF("ITEM", "Ruby Ring")).toBeDefined();
  });

  it("asks only for files that are shipped, in every language", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...LANGUAGES), async (lang) => {
        const fetched = vi.mocked(global.fetch);
        fetched.mockClear();
        await init(lang);
        expect(fetched.mock.calls.length).toBeGreaterThan(0);
        for (const [url] of fetched.mock.calls) {
          const file = String(url).replace(import.meta.env.BASE_URL, "");
          expect(fs.existsSync(path.join(PUBLIC, file)), file).toBe(true);
        }
      }),
      { seed: 20261222, numRuns: 4, examples: [["en"], ["ru"]] },
    );
    await init("en");
  });

  it("loads the client strings of every language, level-up pattern included", async () => {
    for (const lang of LANGUAGES) {
      const strings = await loadClientStrings(lang);
      expect(strings.LOG_LEVEL_UP, lang).toBeInstanceOf(RegExp);
      for (const group of ["char_name", "char_class", "level"]) {
        expect(strings.LOG_LEVEL_UP.source, lang).toContain(`(?<${group}>`);
      }
    }
  });

  it("finds exactly the item records that contain every search term", async () => {
    const lines = fs
      .readFileSync(path.join(PUBLIC, "data/en/items.ndjson"), "utf8")
      .split("\n")
      .filter(Boolean);
    const terms = [
      '"namespace": "UNIQUE"',
      '"namespace": "ITEM"',
      '"category": "Ring"',
      '"category": "Bow"',
      "Ruby",
      "Runemastered",
      '"tradeTag":',
      "Heart",
    ];
    await fc.assert(
      fc.property(
        fc.constantFrom(...terms),
        fc.subarray(terms, { maxLength: 2 }),
        (search, andIncludes) => {
          const wanted = lines.filter((line) =>
            [search, ...andIncludes].every((term) => line.includes(term)),
          );
          expect(Array.from(ITEMS_ITERATOR(search, andIncludes))).toEqual(
            wanted.map((line) => JSON.parse(line)),
          );
        },
      ),
      RUN,
    );
  });
});

describe("augments", () => {
  it("are looked up by their English name whatever the game language", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...LANGUAGES), async (lang) => {
        await loadForLang(lang);
        const names = Object.keys(AUGMENT_DATA_BY_AUGMENT);
        expect(names.length).toBeGreaterThan(50);
        for (const name of names) {
          expect(ITEM_BY_REF("ITEM", name), name).toBeDefined();
          expect(name).toMatch(/^[\x20-\x7eö]+$/);
        }
      }),
      { seed: 20261222, numRuns: 4, examples: [["ru"], ["ja"]] },
    );
    await loadForLang("en");
  });

  it("leave the search as it was after being tried on and taken off", async () => {
    const augments = Object.entries(AUGMENT_DATA_BY_AUGMENT)
      .filter(([, data]) =>
        data!.some((d) => d.categories.includes(ItemCategory.Bow)),
      )
      .map(([name]) => name);
    expect(augments.length).toBeGreaterThan(20);
    await fc.assert(
      fc.property(
        fc.constantFrom(...augments),
        fc.integer({ min: 1, max: 3 }),
        fc.boolean(),
        (augment, sockets, selectFirst) => {
          const { item, preset } = priceCheck(
            itemText({
              ...BASES.bow,
              rarity: "Rare",
              name: "Test Name",
              itemLevel: 80,
              sockets,
              mods: [
                '{ Prefix Modifier "x" (Tier: 1) }\n+50(40-60) to maximum Life',
              ],
            }),
          );
          if (selectFirst && preset.stats.length) {
            preset.stats[0].disabled = !preset.stats[0].disabled;
          }
          const itemBefore = JSON.stringify(item);
          const statsBefore = structuredClone(preset.stats);
          const requestBefore = requestFor(preset, item);

          const storage: StatFilter[] = [];
          handleApplyItemEdits(preset.stats, item, storage, augment);
          expect(storage).toEqual(JSON.parse(JSON.stringify(statsBefore)));
          handleRemoveItemEdits(preset.stats, item, storage);

          expect(storage).toEqual([]);
          expect(JSON.stringify(item)).toBe(itemBefore);
          expect(requestFor(preset, item)).toEqual(requestBefore);
        },
      ),
      RUN,
    );
  });
});
