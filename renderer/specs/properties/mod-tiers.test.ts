import { beforeAll, describe, expect, it } from "vitest";
import { init, loadForLang, STAT_BY_REF_V2 } from "@/assets/data";
import { ItemRarity, parseClipboard, type ParsedItem } from "@/parser";
import { tierInfo } from "@/parser/mod-tiers";
import { tierHint } from "@/web/price-check/filters/tier-hint";
import data from "../../public/data/mod-tiers.json";
import { setupTests } from "@specs/vitest.setup";
import * as fixtures from "../Parser/items";

function parse(text: string): ParsedItem {
  return parseClipboard(text)._unsafeUnwrap();
}

/** one line per prefix or suffix that carries a tier */
function hints(item: ParsedItem): string[] {
  return item.newMods
    .filter(
      ({ info }) =>
        info.tier !== undefined &&
        (info.generation === "prefix" || info.generation === "suffix"),
    )
    .map((mod) => {
      const info = tierInfo(item, mod);
      const own = `${mod.info.name} T${mod.info.tier}`;
      if (!info) return `${own}: -`;
      const ranges = info.best.ranges
        .map((line) => line.map(({ min, max }) => `${min}..${max}`).join(" / "))
        .join(", ");
      return `${own}: ${info.tier}/${info.count}, ilvl allows T${info.bestAtItemLevel}, T1 lvl ${info.best.level} [${ranges}]`;
    });
}

/** the modifiers of modifiersParsers.test.ts, on a base that takes them */
const BOW_FRAGMENT = `Item Class: Bows
Rarity: Rare
Test Song
Obliterator Bow
--------
Item Level: 82
--------
{ Fractured Prefix Modifier "Electrocuting" (Tier: 2) — Damage, Elemental, Lightning, Attack }
Adds 10(1-16) to 273(239-300) Lightning Damage
{ Prefix Modifier "Razor-sharp" (Tier: 3) — Damage, Physical, Attack }
Adds 24(23-35) to 51(39-59) Physical Damage
{ Master Crafted Prefix Modifier "Overpowering" (Tier: 2) — Damage, Elemental, Attack }
109(100-119)% increased Elemental Damage with Attacks
{ Suffix Modifier "of the Drought" (Tier: 1) — Mana, Physical, Attack }
Leeches 7.59(7-7.9)% of Physical Damage as Mana
{ Desecrated Suffix Modifier "of Siphoning" (Tier: 3) — Mana }
Gain 21(21-27) Mana per enemy killed
{ Suffix Modifier "of Acclaim" (Tier: 1) — Attack, Speed }
18(17-19)% increased Attack Speed
`;

function ring(
  itemLevel: number,
  life = `{ Prefix Modifier "Stalwart" (Tier: 5) — Life }
+53(40-59) to maximum Life`,
): ParsedItem {
  return parse(`Item Class: Rings
Rarity: Rare
Test Loop
Prismatic Ring
--------
Item Level: ${itemLevel}
--------
${life}
`);
}

describe("tierInfo on copied items", () => {
  beforeAll(async () => {
    setupTests();
    await init("en");
  });

  // Every "-" below is a modifier the current tables do not have as printed:
  // the range was rebalanced since the copy (most), the modifier was removed
  // from the base (of the Essence, Malignant, flat weapon crit), it comes from
  // the desecration-only pool (of Amanamu), a tier was added above it (of the
  // Drought) or the stat line was reworded (of the Bountiful).
  it("hints only where name, tier and range all match the tables", () => {
    const found: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(fixtures)) {
      if (typeof value !== "object" || !("rawText" in value)) continue;
      const item = parseClipboard(value.rawText);
      if (!item.isOk()) continue;
      const lines = hints(item.value);
      if (lines.length) found[key] = lines;
    }
    found.modifiersParsersFragment = hints(parse(BOW_FRAGMENT));

    expect(found).toMatchInlineSnapshot(`
      {
        "ArmourHighValueRareItem": [
          "Impenetrable T1: 1/8, ilvl allows T1, T1 lvl 75 [101..110]",
          "Hardened T1: -",
          "Unmoving T2: -",
          "of the Titan T1: 1/8, ilvl allows T1, T1 lvl 74 [31..33]",
          "of Allaying T3: 3/5, ilvl allows T1, T1 lvl 76 [56..60]",
          "of the Essence T1: -",
        ],
        "BowThreeAugments": [
          "Cruel T3: 3/8, ilvl allows T2, T1 lvl 82 [170..179]",
          "Razor-sharp T3: 3/9, ilvl allows T1, T1 lvl 75 [26..39 / 44..66]",
          "Blasting T3: 3/10, ilvl allows T2, T1 lvl 81 [88..101 / 133..154]",
          "of Renown T2: 2/5, ilvl allows T1, T1 lvl 37 [17..19]",
          "of the Vampire T1: 1/4, ilvl allows T1, T1 lvl 65 [9..9.9]",
          "of Calamity T3: -",
        ],
        "CharmQuality": [
          "Sprouting T5: 5/8, ilvl allows T1, T1 lvl 76 [285..350]",
          "of the Bountiful T3: -",
        ],
        "FracturedItem": [
          "Flaring T1: 1/9, ilvl allows T1, T1 lvl 75 [26..39 / 44..66]",
          "Bloodthirsty T4: 4/8, ilvl allows T2, T1 lvl 82 [170..179]",
          "Champion's T4: 4/8, ilvl allows T1, T1 lvl 81 [75..79, 175..200]",
          "of Ruin T2: -",
        ],
        "FracturedItemNoModMarked": [
          "Flaring T1: 1/9, ilvl allows T1, T1 lvl 75 [26..39 / 44..66]",
          "Bloodthirsty T4: 4/8, ilvl allows T2, T1 lvl 82 [170..179]",
          "Champion's T4: 4/8, ilvl allows T1, T1 lvl 81 [75..79, 175..200]",
          "of Ruin T2: -",
        ],
        "HighCritWeapon": [
          "Devastating T1: 1/6, ilvl allows T1, T1 lvl 81 [120..139]",
          "of Unmaking T1: -",
        ],
        "HighDamageRareItem": [
          "Merciless T1: 1/8, ilvl allows T1, T1 lvl 82 [170..179]",
          "Dictator's T1: 1/8, ilvl allows T1, T1 lvl 81 [75..79, 175..200]",
          "Flaring T1: -",
          "of the Sniper T1: -",
          "of Bursting T1: 1/2, ilvl allows T1, T1 lvl 82 [2..2]",
        ],
        "ItemAllTheModifierTypes": [
          "Electrocuting T2: -",
          "Razor-sharp T3: -",
          "Overpowering T2: 2/6, ilvl allows T2, T1 lvl 81 [120..139]",
          "of the Drought T1: -",
          "of Siphoning T3: 3/8, ilvl allows T1, T1 lvl 78 [36..45]",
          "of Acclaim T1: 1/5, ilvl allows T1, T1 lvl 37 [17..19]",
        ],
        "MagicItem": [
          "Crackling T7: -",
          "of the Brute T8: 8/8, ilvl allows T6, T1 lvl 74 [31..33]",
        ],
        "Map8Mod": [
          "Puncturing T1: -",
          "Venomous T1: -",
          "Destructive T1: -",
          "Shattering T1: -",
          "of Shocking T1: -",
          "of Fatigue T1: -",
          "of Evasion T1: -",
          "of the Unwavering T1: -",
        ],
        "NewExplicitTypeDefinitions": [
          "Lady's T5: 5/5, ilvl allows T1, T1 lvl 54 [47..50]",
          "Gentian T6: 6/13, ilvl allows T2, T1 lvl 82 [180..189]",
          "Incanter's T1: -",
          "of the Ice T2: 2/8, ilvl allows T2, T1 lvl 82 [41..45]",
          "of the Sorcerer T1: 1/3, ilvl allows T1, T1 lvl 75 [3..3]",
          "of Amanamu T1: -",
        ],
        "RareItem": [
          "Shocking T4: -",
          "Scorching T5: -",
          "Icy T8: -",
          "of Radiance T1: 1/3, ilvl allows T1, T1 lvl 30 [41..60, 15..15]",
        ],
        "RareMap": [
          "Tough T1: -",
          "Fleeting T1: -",
          "Profane T1: -",
          "of the Prism T1: -",
          "of Erosion T1: -",
          "of Hexwarding T1: -",
        ],
        "RareMapFakeAllProps": [
          "Painful T1: -",
          "Enduring T1: -",
          "Slowing T1: -",
          "of the Unwavering T1: -",
          "of Drought T1: -",
          "of Shattering T1: -",
        ],
        "RareWithImplicit": [
          "Vaporous T3: -",
          "of the Wrestler T7: 7/8, ilvl allows T1, T1 lvl 74 [31..33]",
          "of Warmth T3: 3/3, ilvl allows T1, T1 lvl 30 [18..22, 15..15]",
          "of the Penguin T7: 7/8, ilvl allows T2, T1 lvl 82 [41..45]",
        ],
        "SpectreIncSpirit": [
          "Duke's T3: 3/8, ilvl allows T2, T1 lvl 82 [61..65]",
          "Arcing T4: 4/9, ilvl allows T1, T1 lvl 75 [1..4 / 60..71]",
          "Opalescent T5: 5/11, ilvl allows T1, T1 lvl 70 [150..164]",
          "of Excitement T6: 6/6, ilvl allows T1, T1 lvl 79 [60..69]",
          "of the Tutor T5: 5/6, ilvl allows T2, T1 lvl 80 [46..50]",
          "of the Sage T3: 3/8, ilvl allows T1, T1 lvl 74 [31..33]",
        ],
        "TwoImplicitItem": [
          "Transformative T4: 4/5, ilvl allows T1, T1 lvl 75 [28..33]",
          "Fecund T1: -",
          "of the Volcano T3: 3/8, ilvl allows T2, T1 lvl 82 [41..45]",
          "of the Titan T2: 2/9, ilvl allows T2, T1 lvl 81 [34..36]",
          "of Steel Skin T6: 6/10, ilvl allows T1, T1 lvl 72 [254..304]",
        ],
        "TwoLineOneImplicitItem": [
          "of the Simulacrum T1: -",
          "of Phobia T1: -",
        ],
        "WandRareItem": [
          "Malignant T4: -",
          "Frostbound T1: 1/6, ilvl allows T1, T1 lvl 80 [28..30]",
          "of the Hearth T1: 1/3, ilvl allows T1, T1 lvl 30 [18..22, 15..15]",
          "of the Apt T4: 4/5, ilvl allows T1, T1 lvl 60 [35..35]",
        ],
        "modifiersParsersFragment": [
          "Electrocuting T2: -",
          "Razor-sharp T3: -",
          "of the Drought T1: -",
          "of Siphoning T3: 3/8, ilvl allows T1, T1 lvl 78 [36..45]",
          "of Acclaim T1: 1/5, ilvl allows T1, T1 lvl 37 [17..19]",
        ],
      }
    `);
  });

  it("keeps both numbers of a two number line apart", () => {
    const item = parse(fixtures.FracturedItem.rawText);
    const flaring = item.newMods.find((mod) => mod.info.name === "Flaring")!;

    expect(tierInfo(item, flaring)?.best.ranges).toEqual([
      [
        { min: 26, max: 39 },
        { min: 44, max: 66 },
      ],
    ]);
    const t = (key: string, args: unknown[]) => `${key}: ${args.join(", ")}`;
    expect(tierHint(t, item, flaring)?.lines[0]).toBe(
      "filters.tier_best: 26–39 / 44–66, 75",
    );
  });

  it("caps the best tier by the item level", () => {
    const at = (itemLevel: number) => {
      const item = ring(itemLevel);
      return tierInfo(item, item.newMods[0]);
    };
    expect(at(54)).toEqual({
      tier: 5,
      count: 8,
      best: { level: 54, ranges: [[{ min: 120, max: 139 }]] },
      bestAtItemLevel: 1,
    });
    expect(at(53)?.bestAtItemLevel).toBe(2);
    expect(at(30)?.bestAtItemLevel).toBe(5);
    // nothing of this modifier rolls below its lowest tier
    expect(at(0)).toBeUndefined();
  });

  it.each([
    [
      "another range",
      `{ Prefix Modifier "Stalwart" (Tier: 5) — Life }\n+53(40-60) to maximum Life`,
    ],
    [
      "another tier number",
      `{ Prefix Modifier "Stalwart" (Tier: 4) — Life }\n+53(40-59) to maximum Life`,
    ],
    [
      "an unknown name",
      `{ Prefix Modifier "Unheard-of" (Tier: 5) — Life }\n+53(40-59) to maximum Life`,
    ],
    [
      "the other generation",
      `{ Suffix Modifier "Stalwart" (Tier: 5) — Life }\n+53(40-59) to maximum Life`,
    ],
    [
      "a value outside the printed range",
      `{ Prefix Modifier "Stalwart" (Tier: 5) — Life }\n+70(40-59) to maximum Life`,
    ],
  ])("says nothing about %s", (_, life) => {
    const item = ring(80, life);
    expect(item.newMods).toHaveLength(1);
    expect(tierInfo(item, item.newMods[0])).toBeUndefined();
  });

  it.each([ItemRarity.Unique, ItemRarity.Normal])(
    "says nothing about a %s item",
    (rarity) => {
      const item = ring(80);
      expect(tierInfo({ ...item, rarity }, item.newMods[0])).toBeUndefined();
    },
  );

  it("says nothing about jewels", () => {
    const item = parse(`Item Class: Jewels
Rarity: Rare
Test Eye
Ruby
--------
Item Level: 80
--------
{ Prefix Modifier "Armoured" (Tier: 1) }
15(12-18)% increased Armour
`);
    expect(item.newMods).toHaveLength(1);
    expect(tierInfo(item, item.newMods[0])).toBeUndefined();
  });

  it("uses stats the app knows", () => {
    const unknown = new Set<string>();
    for (const [, , lines] of data.rows) {
      for (const ref of lines as Array<string | number>) {
        if (typeof ref === "string" && !STAT_BY_REF_V2(ref)) unknown.add(ref);
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it("reads Thai item text", async () => {
    await loadForLang("th");
    const item = parse(`ชนิดไอเทม: หน้าไม้
ความหายาก: แรร์
Test Bolt
Siege Crossbow
--------
เลเวลไอเทม: 70
--------
{ ม็อดพรีฟิกซ์ "Razor-sharp" (อันดับ: 3) — Damage, Physical, Attack }
เสริมความเสียหาย กายภาพ 24(21-32) ถึง 51(36-54)
{ ม็อดซัฟฟิกซ์ "of the Apt" (อันดับ: 4) }
ลดเงื่อนไขค่าคุณสมบัติที่ต้องการ 20%
`);

    expect(hints(item)).toMatchInlineSnapshot(`
      [
        "Razor-sharp T3: 3/9, ilvl allows T2, T1 lvl 75 [34..51 / 58..86]",
        "of the Apt T4: 4/5, ilvl allows T1, T1 lvl 60 [35..35]",
      ]
    `);
    await loadForLang("en");
  });
});
