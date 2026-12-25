import { beforeAll, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CLIENT_STRINGS as _$, type Stat, type StatGroup } from "@/assets/data";
import { ItemCategory } from "@/parser/meta";
import { ItemRarity } from "@/parser/ParsedItem";
import { ModifierType, translateStatWithRoll } from "@/parser/modifiers";
import { tryParseTranslation } from "@/parser/stat-translations";
import {
  LANGS,
  SEED,
  allStats,
  isGroup,
  itemText,
  loadLang,
  nameplate,
  parse,
  renderMatcher,
  statEntries,
  type Lang,
} from "./arb-parser";

interface MatcherCase {
  stat: Stat;
  modType: ModifierType;
  text: string;
  string: string;
  negate: boolean;
  value: number | undefined;
  context: {
    itemCategory?: ItemCategory;
    itemRarity?: ItemRarity;
    refName?: string;
  };
}

/** An item that may carry this member of a shared-text stat group. */
function contextFor(
  group: StatGroup | undefined,
  member: number,
  modType: string,
): MatcherCase["context"] {
  const tests =
    (group?.resolve as { test?: unknown[] } | undefined)?.test ?? [];
  const claimed = tests.flatMap((t) =>
    typeof t === "string" ? [t] : t ? Object.values(t) : [],
  );
  const neutral = [
    ItemCategory.Ring,
    ItemCategory.Jewel,
    ItemCategory.Helmet,
  ].find((c) => !claimed.includes(c))!;
  const test = tests[member] as
    string | Record<string, string> | null | undefined;
  const value = test && typeof test === "object" ? test[modType] : test;
  if (!value) return { itemCategory: neutral };
  if (value === "WEAPON") return { itemCategory: ItemCategory.Bow };
  if (value === "ARMOUR") return { itemCategory: ItemCategory.Helmet };
  if ((Object.values(ItemCategory) as string[]).includes(value)) {
    return { itemCategory: value as ItemCategory };
  }
  if ((Object.values(ItemRarity) as string[]).includes(value)) {
    return { itemRarity: value as ItemRarity, itemCategory: neutral };
  }
  return { refName: value, itemCategory: neutral };
}

/** Every line the data says the game can print, with the stat it stands for. */
function matcherCases(): MatcherCase[] {
  const entries = statEntries();
  const declaredBy = new Map<string, Set<number>>();
  entries.forEach((entry, idx) => {
    for (const stat of isGroup(entry) ? entry.stats : [entry]) {
      for (const m of stat.matchers) {
        const text = m.advanced ?? m.string;
        declaredBy.set(text, (declaredBy.get(text) ?? new Set()).add(idx));
      }
    }
  });

  return entries.flatMap((entry) => {
    const group = isGroup(entry) ? entry : undefined;
    // pinned by a COUNTEREXAMPLE test below
    if (
      group &&
      "test" in group.resolve &&
      (group.resolve.test as unknown[]).includes("Overseer Tablet")
    ) {
      return [];
    }
    return (group ? group.stats : [entry as Stat]).flatMap((stat, member) =>
      Object.keys(stat.trade.ids ?? {})
        // pseudo stats are trade-site sums, the game never prints them
        .filter((modType) => modType !== ModifierType.Pseudo)
        .flatMap((modType) =>
          stat.matchers.flatMap((m) => {
            const text = m.advanced ?? m.string;
            // signed, comma-decimal and twice-declared lines: COUNTEREXAMPLE tests
            if (/[+-]#|\d,\d/.test(text) || declaredBy.get(text)!.size > 1) {
              return [];
            }
            return [
              {
                stat,
                modType: modType as ModifierType,
                text,
                string: m.string,
                negate: Boolean(m.negate),
                value: m.value,
                context: contextFor(group, member, modType),
              },
            ];
          }),
        ),
    );
  });
}

function expectRecognized(c: MatcherCase, rolls: number[]) {
  const line = renderMatcher(c.text, rolls);
  const parsed = tryParseTranslation(
    { string: line, unscalable: false },
    c.modType,
    c.context,
  );
  const where = `${c.modType} ${JSON.stringify(line)}`;
  expect(
    parsed?.stat.matchers.map((m) => m.advanced ?? m.string),
    where,
  ).toContain(c.text);

  const count = c.text.split("#").length - 1;
  // a literal digit makes it ambiguous which number is the roll
  if (/\d/.test(c.text) || c.stat.ref === "# uses remaining") return;
  if (count === 0 && c.value !== undefined) {
    if (c.value === 0) return; // COUNTEREXAMPLE test below
    // two passives may share a name; the clipboard cannot tell them apart
    expect(
      c.stat.matchers.filter((m) => m.string === c.string).map((m) => m.value),
      where,
    ).toContain(parsed!.roll!.value);
  } else if (count === 1 || count === 2 || count === 4) {
    const used = rolls.slice(0, count);
    const mean = used.reduce((a, b) => a + b, 0) / count;
    expect(parsed!.roll!.value, where).toBe(c.negate ? -mean : mean);
  }
}

const distinctRolls = fc.uniqueArray(fc.integer({ min: 2, max: 900 }), {
  minLength: 8,
  maxLength: 8,
});

describe("stat lines (en), every declared line", () => {
  let cases: MatcherCase[];

  beforeAll(async () => {
    await loadLang("en");
    cases = matcherCases();
  });

  it("is recognized, on an item that can roll it, with the rolled value", async () => {
    expect(cases.length).toBeGreaterThan(5000);
    for (const c of cases) expectRecognized(c, [7, 9, 11, 13, 15, 17, 19, 21]);
  }, 30_000);
});

describe.each(LANGS)("stat lines (%s), sampled", (lang: Lang) => {
  let cases: MatcherCase[];
  let grouped: MatcherCase[];
  let manyNumbers: MatcherCase[];
  let optioned: MatcherCase[];

  beforeAll(async () => {
    await loadLang(lang);
    cases = matcherCases();
    const inGroup = new Set(
      statEntries().flatMap((e) => (isGroup(e) ? e.stats : [])),
    );
    const refsInGroup = new Set([...inGroup].map((s) => s.ref));
    grouped = cases.filter((c) => refsInGroup.has(c.stat.ref));
    manyNumbers = cases.filter(
      (c) => (c.text.match(/#|\d+/g)?.length ?? 0) >= 3,
    );
    // option value 0 is a COUNTEREXAMPLE test below
    optioned = cases.filter(
      (c) => c.value && c.modType === ModifierType.Explicit,
    );
  });

  it("is recognized whatever it rolls, including shared-text and many-number lines", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom(...cases),
          fc.constantFrom(...grouped),
          fc.constantFrom(...manyNumbers),
        ),
        distinctRolls,
        expectRecognized,
      ),
      { seed: SEED, numRuns: 300 },
    );
  });

  it("keeps recognizing it when an empty () is left where advanced values were missing", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...cases.filter((c) => !c.text.includes("("))),
        fc.nat(),
        (c, at) => {
          const words = renderMatcher(c.text, [7, 9, 11, 13]).split(" ");
          words[at % words.length] += "()";
          const parsed = tryParseTranslation(
            { string: words.join(" "), unscalable: false },
            c.modType,
            c.context,
          );
          expect(
            parsed?.stat.matchers.map((m) => m.advanced ?? m.string),
            words.join(" "),
          ).toContain(c.text);
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });

  it("an option line is translated back to the same option", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...optioned), distinctRolls, (c, rolls) => {
        const parsed = tryParseTranslation(
          { string: renderMatcher(c.text, rolls), unscalable: false },
          c.modType,
          c.context,
        )!;
        const shown = translateStatWithRoll(
          {
            stat: parsed.stat,
            type: c.modType,
            sources: [],
          },
          parsed.roll,
        );
        // synonym lines share an option value; any of them may be shown
        expect(
          c.stat.matchers
            .filter((m) => m.string === shown.string)
            .map((m) => m.value),
          `${c.string} -> ${shown.string}`,
        ).toContain(c.value);
      }),
      { seed: SEED, numRuns: 100 },
    );
  });
});

describe("stat lines the parser cannot recognize", () => {
  const recognized = (line: string, modType: ModifierType, item = {}) =>
    tryParseTranslation({ string: line, unscalable: false }, modType, item);

  it.fails(
    "COUNTEREXAMPLE: 'Attacks cannot inflict Bleeding' loses its declared value 0",
    async () => {
      await loadLang("en");
      expect(
        recognized("Attacks cannot inflict Bleeding", ModifierType.Implicit)
          ?.roll?.value,
      ).toBe(0);
    },
  );

  it.fails(
    "COUNTEREXAMPLE: option value 0 is labelled 'BUG_STAT_ID: …' instead of the item's line",
    async () => {
      await loadLang("en");
      const parsed = recognized(
        "You can only Socket 2 Ruby Jewels in this item",
        ModifierType.Explicit,
      )!;
      const shown = translateStatWithRoll(
        { stat: parsed.stat, type: ModifierType.Explicit, sources: [] },
        parsed.roll,
      );
      expect(shown.string).not.toContain("BUG_STAT_ID");
    },
  );

  it.fails(
    "COUNTEREXAMPLE: 'Grenade Skills have +1 Cooldown Use' (data matcher carries the sign)",
    async () => {
      await loadLang("en");
      expect(
        recognized("Grenade Skills have +1 Cooldown Use", ModifierType.Explicit)
          ?.stat.ref,
      ).toBeDefined();
    },
  );

  it.fails(
    "COUNTEREXAMPLE: Overseer Tablet map boss Essence line (group keyed by item name)",
    async () => {
      await loadLang("en");
      const item = parse(
        itemText(
          nameplate(_$.RARITY_NORMAL, "Overseer Tablet"),
          [`${_$.ITEM_LEVEL}80`],
          [
            '{ Prefix Modifier "Essence" (Tier: 1) }',
            "Areas with Powerful Map Bosses contain 2 additional Essences",
          ],
        ),
      );
      expect(item.unknownModifiers).toEqual([]);
    },
  );

  it.fails(
    "COUNTEREXAMPLE: ja rune 'チャームスロット 1' (same text declared by two stat entries)",
    async () => {
      await loadLang("ja");
      expect(
        recognized("チャームスロット 1", ModifierType.Augment)?.stat.ref,
      ).toBeDefined();
    },
  );

  it.fails(
    "COUNTEREXAMPLE: pt projectile line whose '3,5' counts as two numbers, five in all, is unrecognized",
    async () => {
      await loadLang("pt");
      const matcher = allStats()
        .flatMap((s) => s.matchers)
        .find(
          (m) => m.string.includes("3,5 metros") && m.string.includes("#"),
        )!;
      expect(
        recognized(renderMatcher(matcher.string, [20]), ModifierType.Explicit)
          ?.stat.ref,
      ).toBeDefined();
    },
  );
});
