import { beforeAll, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import fs from "fs";
import path from "path";
import {
  CLIENT_STRINGS as _$,
  TRADE_ITEM_BY_REF,
  type BaseType,
} from "@/assets/data";
import { loadClientStrings } from "@/assets/client-string-loader";
import { parseClipboard } from "@/parser/Parser";
import { ItemCategory } from "@/parser/meta";
import {
  LANGS,
  SEED,
  equipmentBases,
  itemText,
  itemsOf,
  loadLang,
  nameplate,
  parse,
  refNamesByName,
  singleNamed,
  type Lang,
} from "./arb-parser";

const DISPLAY_NAME: Record<Lang, string> = {
  "en": "English",
  "ru": "Русский",
  "fr": "Français",
  "de": "Deutsch",
  "pt": "Português (Brasil)",
  "es": "Español",
  "th": "ไทย",
  "ko": "한국어",
  "cmn-Hant": "正體中文",
  "ja": "日本語",
};

type Decorate = (name: string) => string;
/** How each client prints a superior / exceptional Normal item. */
const QUALITY_PREFIXES: Record<Lang, Decorate[]> = {
  "en": [(n) => `Superior ${n}`, (n) => `Exceptional ${n}`],
  "ru": [(n) => `${n} высокого качества`, (n) => `Образцовый ${n}`],
  "fr": [(n) => `${n} supérieur`, (n) => `Exceptionnel ${n}`],
  "de": [(n) => `${n} (hochwertig)`, (n) => `Außergewöhnlicher ${n}`],
  "pt": [(n) => `${n} Superior`, (n) => `${n} Excepcional`],
  "es": [(n) => `${n} Superior`, (n) => `${n} excepcional`],
  "th": [(n) => `Superior ${n}`, (n) => `${n} ดีเด่น`],
  "ko": [(n) => `상급 ${n}`, (n) => `특출난 ${n}`],
  "cmn-Hant": [(n) => `精良的 ${n}`, (n) => `卓越 ${n}`],
  "ja": [(n) => `上質な ${n}`, (n) => `規格外の ${n}`],
};

describe.each(LANGS)("parser names (%s)", (lang) => {
  let bases: BaseType[];
  let runeforged: BaseType[];
  let sameName: Map<string, string[]>;
  let uniques: Array<{ unique: BaseType; base: BaseType }>;
  let uniqueSameName: Map<string, string[]>;
  let gems: BaseType[];
  let gemSameName: Map<string, string[]>;
  let uncut: BaseType[];
  let foreign: Array<{ lang: Lang; strings: typeof _$ }>;

  beforeAll(async () => {
    await loadLang(lang);
    bases = singleNamed(equipmentBases());
    runeforged = bases.filter((b) => /^Rune(forged|mastered) /.test(b.refName));
    const items = itemsOf("ITEM");
    sameName = refNamesByName(items);
    const byRef = new Map(singleNamed(items).map((i) => [i.refName, i]));
    // the data also carries a few placeholder records with no name at all
    const uniqueItems = itemsOf("UNIQUE").filter((unique) => unique.name);
    uniqueSameName = refNamesByName(uniqueItems);
    uniques = uniqueItems.flatMap((unique) => {
      const base = byRef.get(unique.unique!.base);
      // a base name two bases share is pinned by a COUNTEREXAMPLE test
      return base && sameName.get(base.name)!.length === 1
        ? [{ unique, base }]
        : [];
    });
    gems = singleNamed(itemsOf("GEM"));
    gemSameName = refNamesByName(gems);
    uncut = items.filter((i) => i.craftable?.category === "UncutSkillGem");
    foreign = await Promise.all(
      LANGS.filter((other) => other !== lang).map(async (other) => ({
        lang: other,
        strings: await loadClientStrings(other),
      })),
    );
  });

  it("an item copied from a client in another language names both languages", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    for (const other of foreign) {
      const text = itemText(
        [
          `${other.strings.ITEM_CLASS}X`,
          `${other.strings.RARITY}${other.strings.RARITY_RARE}`,
          "Grim Route",
          "Stellar Amulet",
        ],
        [`${other.strings.ITEM_LEVEL}80`],
      );
      expect(parseClipboard(text)._unsafeUnwrapErr()).toBe(
        `item.wrong_language|${DISPLAY_NAME[other.lang]}|${DISPLAY_NAME[lang]}`,
      );
    }
    vi.mocked(console.log).mockRestore();
  });

  it("every equipment base resolves from its localized name, plain or with a quality prefix", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          { weight: 4, arbitrary: fc.constantFrom(...bases) },
          { weight: 1, arbitrary: fc.constantFrom(...runeforged) },
        ),
        fc.constantFrom(-1, 0, 1),
        async (base, prefix) => {
          const printed =
            prefix < 0 ? base.name : QUALITY_PREFIXES[lang][prefix](base.name);
          const item = parse(
            itemText(nameplate(_$.RARITY_NORMAL, printed), [
              `${_$.ITEM_LEVEL}80`,
            ]),
          );
          expect(sameName.get(base.name)).toContain(item.info.refName);
        },
      ),
      { seed: SEED, numRuns: 60 },
    );
  });

  it("every unique resolves to the variant on the base printed under its name", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...uniques),
        async ({ unique, base }) => {
          const item = parse(
            itemText(nameplate(_$.RARITY_UNIQUE, unique.name, base.name), [
              `${_$.ITEM_LEVEL}80`,
            ]),
          );
          expect(uniqueSameName.get(unique.name)).toContain(item.info.refName);
          expect(sameName.get(base.name)).toContain(item.info.unique!.base);
        },
      ),
      { seed: SEED, numRuns: 60 },
    );
  });

  it("a gem keeps its own identity, with or without a class line, even if its text names another gem", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...gems),
        fc.constantFrom(...gems),
        fc.boolean(),
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 5 }),
        async (gem, other, withClass, level, quality, sockets) => {
          const plate = nameplate(_$.RARITY_GEM, gem.name);
          const item = parse(
            itemText(
              withClass ? plate : plate.slice(1),
              [
                "Buff, Persistent",
                `${_$.GEM_LEVEL}${level}`,
                `${_$.QUALITY}+${quality}% (augmented)`,
              ],
              [`${_$.SOCKETS}${Array(sockets).fill("G").join(" ")}`],
              [other.name],
              ["Skill description."],
            ),
          );
          expect(gemSameName.get(gem.name)).toContain(item.info.refName);
          expect(item.category).toBe(ItemCategory.Gem);
          expect(item.gemLevel).toBe(level);
          expect(item.quality).toBe(quality);
          expect(item.gemSockets!.number).toBe(sockets);
        },
      ),
      { seed: SEED, numRuns: 40 },
    );
  });

  it("an uncut gem copied without a class line stays a currency-rarity item", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...uncut), async (gem) => {
        const item = parse(
          itemText(
            nameplate(_$.RARITY_CURRENCY, gem.name).slice(1),
            [`${_$.GEM_LEVEL}19`],
            [`${_$.ITEM_LEVEL}19`],
          ),
        );
        expect(item.info.refName).toBe(gem.refName);
        expect(item.category).toBe(ItemCategory.Currency);
        expect(item.itemLevel).toBe(19);
      }),
      { seed: SEED, numRuns: 20 },
    );
  });
});

describe("parser names: items with a second translated name", () => {
  it("es base 'Yelmo gladiatoria forjado con runas' is recognised", async () => {
    await loadLang("es");
    const item = parse(
      itemText(
        nameplate(_$.RARITY_NORMAL, "Yelmo gladiatoria forjado con runas"),
        [`${_$.ITEM_LEVEL}80`],
      ),
    );
    expect(item.info.refName).toBe("Runeforged Gladiatorial Helm");
  });

  it.each([
    ["เร่งโต", "Accelerated Growth"],
    ["ระเบิดสะเก็ดกระดูก", "Bone Shrapnel"],
    ["หลุมอุกกาบาต", "Crater"],
    ["ระเบิดพลังธาตุ", "Elemental Discharge"],
    ["ปลดปล่อย", "Unleash"],
    ["Unleash", "Unleash"],
  ])("th gem %s is recognised as %s", async (name, refName) => {
    await loadLang("th");
    const item = parse(
      itemText(nameplate(_$.RARITY_GEM, name), [`${_$.GEM_LEVEL}1`]),
    );
    expect(item.info.refName).toBe(refName);
  });

  it.fails(
    "COUNTEREXAMPLE: fr unique 'Ricochefer' on Warden Bow (name shared with Protector Bow) fails to parse",
    async () => {
      await loadLang("fr");
      const item = parse(
        itemText(
          nameplate(_$.RARITY_UNIQUE, "Ricochefer", "Arc de protecteur"),
          [`${_$.ITEM_LEVEL}80`],
        ),
      );
      expect(item.info.refName).toBe("Ironbound");
    },
  );
});

const EN_AFFIX_PREFIXES = [
  "Crackling",
  "Glowing",
  "Athlete's",
  "Reinforced",
  "Sturdy",
  "Fecund",
];
const EN_AFFIX_SUFFIXES = [
  "of the Brute",
  "of Tzteosh",
  "of the Gorilla",
  "of Skill",
];
const ZH_AFFIXES = ["閃耀的", "堅固的", "灼熱之", "迅捷的"];

function tradeItemTypes(): string[] {
  const file = path.resolve(__dirname, "../data/items.json");
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
    result: Array<{ entries: Array<{ type: string; name?: string }> }>;
  };
  return data.result.flatMap((group) =>
    group.entries.filter((e) => !e.name).map((e) => e.type),
  );
}

describe("magic item names (en)", () => {
  let bases: BaseType[];
  let names: Set<string>;
  let tradeOnly: string[];

  beforeAll(async () => {
    await loadLang("en");
    bases = equipmentBases();
    names = new Set(itemsOf("ITEM").map((i) => i.refName));
    tradeOnly = tradeItemTypes().filter((type) => !names.has(type));
    // trade site items load in the background once something asks for them
    await vi.waitFor(() =>
      expect(TRADE_ITEM_BY_REF({ name: tradeOnly[0] }, true)).toBeDefined(),
    );
  });

  it("the base is found whatever affixes surround it, even ones only the trade site knows", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...bases),
        fc.option(
          fc.oneof(
            fc.constantFrom(...EN_AFFIX_PREFIXES),
            fc.constantFrom(...tradeOnly),
          ),
          { nil: "" },
        ),
        fc.option(fc.constantFrom(...EN_AFFIX_SUFFIXES), { nil: "" }),
        async (base, prefix, suffix) => {
          const printed = [prefix, base.name, suffix].filter(Boolean).join(" ");
          const words = printed.split(" ");
          // a longer real base inside the name would legitimately win
          fc.pre(
            words.every((_, start) =>
              words.every((_, end) => {
                const window = words.slice(start, end + 1).join(" ");
                return window.length <= base.name.length || !names.has(window);
              }),
            ),
          );
          const item = parse(
            itemText(nameplate(_$.RARITY_MAGIC, printed), [
              `${_$.ITEM_LEVEL}80`,
            ]),
          );
          expect(item.info.refName).toBe(base.refName);
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });

  it("an item whose base only the trade site lists is still found", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...tradeOnly), async (type) => {
        const item = parse(
          itemText(nameplate(_$.RARITY_RARE, "Grim Edge", type), [
            `${_$.ITEM_LEVEL}80`,
          ]),
        );
        expect(item.info.refName).toBe(type);
        expect(item.category).toBeDefined();
      }),
      { seed: SEED, numRuns: 20 },
    );
  });

  it("a wombgift is a wombgift although the game calls its rarity Currency", async () => {
    const gifts = itemsOf("ITEM").filter(
      (i) => i.craftable?.category === "BrequelFruit",
    );
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...gifts), async (gift) => {
        const item = parse(
          itemText(nameplate(_$.RARITY_CURRENCY, gift.name), [
            `${_$.STACK_SIZE}1/10`,
          ]),
        );
        expect(item.category).toBe(ItemCategory.Wombgift);
      }),
      { seed: SEED, numRuns: 10 },
    );
  });
});

describe("magic item names (cmn-Hant)", () => {
  let bases: BaseType[];
  let sameName: Map<string, string[]>;

  beforeAll(async () => {
    await loadLang("cmn-Hant");
    bases = singleNamed(equipmentBases());
    sameName = refNamesByName(itemsOf("ITEM"));
  });

  it("the base is found although affixes are glued to it without spaces", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...bases),
        fc.constantFrom(...ZH_AFFIXES),
        fc.option(fc.constantFrom(...ZH_AFFIXES), { nil: "" }),
        async (base, first, second) => {
          // a longer real base ending in the affix characters would legitimately win
          fc.pre(!sameName.has(`${first.slice(-1)}${base.name}`));
          const item = parse(
            itemText(
              nameplate(_$.RARITY_MAGIC, `${second}${first}${base.name}`),
              [`${_$.ITEM_LEVEL}80`],
            ),
          );
          expect(sameName.get(base.name)).toContain(item.info.refName);
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});
