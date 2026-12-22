import { beforeAll, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CLIENT_STRINGS as _$, type Stat } from "@/assets/data";
import { parseAffixStrings } from "@/parser/Parser";
import { ModifierType } from "@/parser/modifiers";
import {
  LANGS,
  SEED,
  allStats,
  itemText,
  itemsOf,
  loadLang,
  nameplate,
  parse,
  renderMatcher,
  type Lang,
} from "./arb-parser";

const TIER_LABEL: Record<Lang, string> = {
  "en": "Tier: ",
  "ru": "Уровень: ",
  "fr": "Palier : ",
  "de": "Level: ",
  "pt": "Nível: ",
  "es": "Grado: ",
  "th": "อันดับ: ",
  "ko": "등급: ",
  "cmn-Hant": "階層：",
  "ja": "ティア: ",
};
/** Clients that print the fractured/desecrated/crafted marker after the name. */
const MARKER_AFTER_NAME: Partial<Record<Lang, true>> = { es: true, th: true };

type Flavor =
  | "prefix"
  | "suffix"
  | "fractured"
  | "desecrated"
  | "crafted"
  | "implicit"
  | "enchant"
  | "corrupted"
  | "vaal";

const EXPECTED: Record<Flavor, { type: ModifierType; generation?: string }> = {
  prefix: { type: ModifierType.Explicit, generation: "prefix" },
  suffix: { type: ModifierType.Explicit, generation: "suffix" },
  fractured: { type: ModifierType.Fractured, generation: "prefix" },
  desecrated: { type: ModifierType.Desecrated, generation: "suffix" },
  crafted: { type: ModifierType.Crafted, generation: "prefix" },
  implicit: { type: ModifierType.Implicit },
  enchant: { type: ModifierType.Enchant },
  corrupted: { type: ModifierType.Enchant, generation: "corrupted" },
  vaal: { type: ModifierType.Explicit, generation: "mutated" },
};

function header(lang: Lang, flavor: Flavor, tier: number | undefined): string {
  const name = lang === "fr" ? "«Seed»" : '"Seed"';
  const marked = (marker: string, type: string) =>
    MARKER_AFTER_NAME[lang]
      ? `${type} ${name} ${marker}`
      : `${marker} ${type} ${name}`;
  const text = {
    prefix: () => `${_$.PREFIX_MODIFIER} ${name}`,
    suffix: () => `${_$.SUFFIX_MODIFIER} ${name}`,
    fractured: () => marked(_$.FRACTURED_MODIFIER, _$.PREFIX_MODIFIER),
    desecrated: () => marked(_$.DESECRATED_MODIFIER, _$.SUFFIX_MODIFIER),
    crafted: () => marked(_$.CRAFTED_MODIFIER, _$.PREFIX_MODIFIER),
    implicit: () => _$.IMPLICIT_MODIFIER,
    enchant: () => _$.ENCHANT_MODIFIER,
    corrupted: () => _$.CORRUPTED_MODIFIER,
    vaal: () => _$.VAAL_UNIQUE_MODIFIER,
  }[flavor]();
  const rank = tier === undefined ? "" : ` (${TIER_LABEL[lang]}${tier})`;
  return `{ ${text}${rank} }`;
}

const LIFE = "# to maximum Life";
/** Only these headers carry a quoted name, and with it a tier. */
const NAMED: Partial<Record<Flavor, true>> = {
  prefix: true,
  suffix: true,
  fractured: true,
  desecrated: true,
  crafted: true,
};

describe.each(LANGS)("modifier headers (%s)", (lang) => {
  let life: string;
  let amulet: string;

  beforeAll(async () => {
    await loadLang(lang);
    life = allStats().find((s) => s.ref === LIFE)!.matchers[0].string;
    amulet = itemsOf("ITEM").find((i) => i.refName === "Stellar Amulet")!.name;
  });

  it("decide the modifier type, generation and tier of the lines under them", async () => {
    // French named headers cannot be parsed, see the COUNTEREXAMPLE test
    const flavors = (Object.keys(EXPECTED) as Flavor[]).filter(
      (flavor) => lang !== "fr" || !NAMED[flavor],
    );
    await fc.assert(
      fc.property(
        fc.array(
          fc
            .record({
              flavor: fc.constantFrom(...flavors),
              tier: fc.option(fc.integer({ min: 1, max: 15 }), {
                nil: undefined,
              }),
              value: fc.integer({ min: 2, max: 200 }),
            })
            .map((mod) =>
              NAMED[mod.flavor] ? mod : { ...mod, tier: undefined },
            ),
          { minLength: 1, maxLength: 4 },
        ),
        (mods) => {
          const item = parse(
            itemText(
              nameplate(_$.RARITY_RARE, "Grim Route", amulet),
              [`${_$.ITEM_LEVEL}80`],
              mods.flatMap((mod) => [
                header(lang, mod.flavor, mod.tier),
                renderMatcher(life, [mod.value]),
              ]),
            ),
          );
          expect(item.unknownModifiers).toEqual([]);
          // the parser may reorder modifiers, so compare them as a multiset
          const sorted = (rows: unknown[]) =>
            rows.map((row) => JSON.stringify(row)).sort();
          expect(
            sorted(
              item.newMods.map((mod) => [
                mod.info.type,
                mod.info.generation,
                mod.info.tier,
                mod.stats.map((s) => s.roll!.value),
              ]),
            ),
          ).toEqual(
            sorted(
              mods.map((mod) => [
                EXPECTED[mod.flavor].type,
                EXPECTED[mod.flavor].generation,
                mod.tier,
                [mod.value],
              ]),
            ),
          );
          expect(Boolean(item.isFractured)).toBe(
            mods.some((mod) => mod.flavor === "fractured"),
          );
        },
      ),
      { seed: SEED, numRuns: 60 },
    );
  });

  it("an unrevealed modifier, named or not, marks the item veiled and loses nothing else", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom("PREFIX", "SUFFIX"),
        fc.constantFrom("", ' "Veiled"'),
        fc.integer({ min: 2, max: 200 }),
        (kind, name, value) => {
          const veiled =
            kind === "PREFIX"
              ? [_$.PREFIX_MODIFIER, _$.VEILED_PREFIX]
              : [_$.SUFFIX_MODIFIER, _$.VEILED_SUFFIX];
          const item = parse(
            itemText(
              nameplate(_$.RARITY_RARE, "Grim Route", amulet),
              [`${_$.ITEM_LEVEL}80`],
              [
                header(lang, "prefix", 3),
                renderMatcher(life, [value]),
                `{ ${veiled[0]}${lang === "fr" ? name.replace(/"(.*)"/, "«$1»") : name} }`,
                veiled[1],
              ],
            ),
          );
          expect(item.isVeiled).toBe(true);
          expect(item.unknownModifiers).toEqual([]);
          expect(item.statsByType.map((c) => c.sources[0].contributes!.value)) //
            .toEqual([value]);
        },
      ),
      { seed: SEED, numRuns: 20 },
    );
  });
});

const EXPLICIT_HEADERS = {
  explicit: '{ Prefix Modifier "Seed" (Tier: 1) }',
  fractured: '{ Fractured Prefix Modifier "Seed" (Tier: 1) }',
  desecrated: '{ Desecrated Suffix Modifier "Seed" (Tier: 1) }',
  crafted: '{ Crafted Prefix Modifier "Seed" (Tier: 1) }',
} as const;

describe("modifiers (en)", () => {
  let amulet: string[];
  let allocations: string[];
  let grantSkills: Stat[];

  beforeAll(async () => {
    await loadLang("en");
    amulet = nameplate(_$.RARITY_RARE, "Grim Route", "Stellar Amulet");
    allocations = allStats()
      .find((s) => s.ref === "Allocates #")!
      .matchers.map((m) => m.string)
      .filter((s) => !s.includes("#"));
    grantSkills = allStats().filter((s) => s.ref.startsWith("Grants Skill: "));
  });

  const rare = (...mods: string[]) =>
    parse(itemText(amulet, [`${_$.ITEM_LEVEL}80`], mods));

  it("one stat spread over explicit-like modifiers totals to one filter, implicit stays apart", async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom(
              ...(Object.keys(EXPLICIT_HEADERS) as Array<
                keyof typeof EXPLICIT_HEADERS
              >),
            ),
            fc.integer({ min: 1, max: 200 }),
          ),
          { minLength: 1, maxLength: 4 },
        ),
        fc.integer({ min: 1, max: 200 }),
        (mods, implicit) => {
          const item = rare(
            "{ Implicit Modifier }",
            `+${implicit} to maximum Life`,
            ...mods.flatMap(([flavor, value]) => [
              EXPLICIT_HEADERS[flavor],
              `+${value} to maximum Life`,
            ]),
          );
          const totals = item.statsByType.map((calc) => ({
            implicit: calc.type === ModifierType.Implicit,
            total: calc.sources.reduce((a, s) => a + s.contributes!.value, 0),
          }));
          expect(totals).toEqual([
            { implicit: true, total: implicit },
            {
              implicit: false,
              total: mods.reduce((a, [, value]) => a + value, 0),
            },
          ]);
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });

  it("distinct allocations stay distinct filters", async () => {
    await fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(...allocations), {
          minLength: 2,
          maxLength: 4,
        }),
        (lines) => {
          const item = rare(
            ...lines.flatMap((line) => ["{ Unique Modifier }", line]),
          );
          expect(
            item.statsByType.map((calc) =>
              calc.sources.map((s) => s.stat.translation.string),
            ),
          ).toEqual(lines.map((line) => [line]));
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });

  it("(rune) and (enchant) lines without a header become augment and enchant modifiers", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(
          ["(rune)", ModifierType.Augment] as const,
          ["(enchant)", ModifierType.Enchant] as const,
        ),
        fc.integer({ min: 1, max: 200 }),
        ([tag, type], value) => {
          const item = rare(`+${value} to maximum Life ${tag}`);
          expect(item.unknownModifiers).toEqual([]);
          expect(item.newMods.map((mod) => mod.info.type)).toEqual([type]);
          expect(item.newMods[0].stats[0].roll!.value).toBe(value);
        },
      ),
      { seed: SEED, numRuns: 30 },
    );
  });

  it("reminder text, in any bracket style and across lines, is neither a modifier nor unknown", async () => {
    const word = fc.constantFrom("Life", "enemies", "99", "+5%", "ชีวิต", "命");
    const reminder = fc
      .tuple(
        fc.constantFrom(["(", ")"], ["（", "）"]),
        fc.constantFrom("", " "),
        fc.array(
          fc
            .array(word, { minLength: 1, maxLength: 4 })
            .map((w) => w.join(" ")),
          { minLength: 1, maxLength: 3 },
        ),
      )
      .map(([[open, close], indent, lines]) => {
        const out = [...lines];
        out[0] = `${indent}${open}${out[0]}`;
        out[out.length - 1] += close;
        return out;
      });
    await fc.assert(
      fc.property(
        reminder,
        reminder,
        fc.integer({ min: 1, max: 200 }),
        (before, after, value) => {
          const item = rare(
            '{ Prefix Modifier "Seed" (Tier: 1) }',
            ...before,
            `+${value} to maximum Life`,
            ...after,
          );
          expect(item.unknownModifiers).toEqual([]);
          expect(item.newMods[0].stats.map((s) => s.roll!.value)).toEqual([
            value,
          ]);
        },
      ),
      { seed: SEED, numRuns: 60 },
    );
  });

  it("a granted skill line is understood; the built-in weapon skills are left out quietly", async () => {
    const builtin = [
      "Grants Skill: Parry",
      "Grants Skill: Raise Shield",
      "Grants Skill: Spear Throw",
    ];
    await fc.assert(
      fc.property(
        fc.oneof(
          { weight: 3, arbitrary: fc.constantFrom(...grantSkills) },
          {
            weight: 1,
            arbitrary: fc.constantFrom(
              ...grantSkills.filter((s) => builtin.includes(s.ref)),
            ),
          },
        ),
        fc.integer({ min: 1, max: 20 }),
        (skill, level) => {
          const item = parse(
            itemText(
              nameplate(_$.RARITY_RARE, "Grim Route", "Chiming Staff"),
              [renderMatcher(skill.matchers[0].string, [level])],
              [`${_$.ITEM_LEVEL}80`],
            ),
          );
          expect(item.unknownModifiers).toEqual([]);
          expect(item.statsByType.map((c) => [c.type, c.stat.ref])).toEqual(
            builtin.includes(skill.ref)
              ? []
              : [[ModifierType.Skill, skill.ref]],
          );
        },
      ),
      { seed: SEED, numRuns: 120 },
    );
  });

  it("relic modifiers are sanctum modifiers", async () => {
    const sanctum = allStats().filter(
      (s) =>
        s.trade.ids?.[ModifierType.Sanctum] &&
        !/[+-]#/.test(s.matchers[0].string),
    );
    const relics = itemsOf("ITEM").filter(
      (i) => i.craftable?.category === "Relic",
    );
    await fc.assert(
      fc.property(
        fc.constantFrom(...sanctum),
        fc.constantFrom(...relics),
        fc.integer({ min: 2, max: 50 }),
        (stat, relic, value) => {
          const item = parse(
            itemText(
              nameplate(_$.RARITY_MAGIC, relic.name),
              [`${_$.ITEM_LEVEL}80`],
              [
                '{ Prefix Modifier "Seed" (Tier: 1) }',
                renderMatcher(stat.matchers[0].string, [value]),
              ],
            ),
          );
          expect(item.unknownModifiers).toEqual([]);
          expect(item.statsByType.map((c) => c.type)).toEqual([
            ModifierType.Sanctum,
          ]);
        },
      ),
      { seed: SEED, numRuns: 40 },
    );
  });

  it("chat link markup is reduced to the words the player sees", async () => {
    const plain = fc.stringMatching(/^[a-zA-Z0-9 %+#:-]{0,8}$/);
    const word = fc.stringMatching(/^[a-zA-Z0-9 ]{1,8}$/);
    const segment = fc.oneof(
      plain.map((s) => ({ raw: s, shown: s })),
      word.map((s) => ({ raw: `[${s}]`, shown: s })),
      fc.tuple(word, word).map(([key, shown]) => ({
        raw: `[${key}|${shown}]`,
        shown,
      })),
    );
    await fc.assert(
      fc.property(fc.array(segment, { maxLength: 8 }), (segments) => {
        expect(parseAffixStrings(segments.map((s) => s.raw).join(""))).toBe(
          segments.map((s) => s.shown).join(""),
        );
      }),
      { seed: SEED, numRuns: 100 },
    );
  });
});

describe("modifier headers the parser cannot read", () => {
  it.fails(
    "COUNTEREXAMPLE: fr header name, tier and generation are swallowed by the header regex",
    async () => {
      await loadLang("fr");
      const amulet = itemsOf("ITEM").find(
        (i) => i.refName === "Stellar Amulet",
      )!.name;
      const life = allStats().find((s) => s.ref === LIFE)!.matchers[0].string;
      const item = parse(
        itemText(
          nameplate(_$.RARITY_RARE, "Grim Route", amulet),
          [`${_$.ITEM_LEVEL}80`],
          ["{ Préfixe «Seed» (Palier : 3) }", renderMatcher(life, [20])],
        ),
      );
      expect(item.newMods[0].info.tier).toBe(3);
    },
  );
});
