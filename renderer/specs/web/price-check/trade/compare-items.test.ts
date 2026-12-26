import { beforeEach, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { compareItems } from "@/web/price-check/trade/compare-items";
import {
  __testExports,
  DisplayItem,
} from "@/web/price-check/trade/pathofexile-trade";
import { setupTests } from "@specs/vitest.setup";

const LIFE = "explicit.stat_3299347043";
const MANA = "explicit.stat_1050105434";
const STRENGTH = "explicit.stat_4080418644";
const COLD_DAMAGE = "explicit.stat_4067062424";
const FIRE_DAMAGE = "explicit.stat_709508406";
const ATTRIBUTE_REQUIREMENTS = "explicit.stat_3639275092";
const ENERGY_SHIELD = "explicit.stat_3489782002";
const COLD_RESISTANCE = "explicit.stat_4220027924";
const BOLTS = "explicit.stat_1967051901";
const LESS_SPEED = "explicit.stat_2146799605";
const POISON = "explicit.stat_3301100256";

const myRing = `Item Class: Rings
Rarity: Rare
Rune Loop
Prismatic Ring
--------
Item Level: 79
--------
{ Implicit Modifier — Life }
+20(20-30) to maximum Life
--------
{ Prefix Modifier "Fecund" (Tier: 3) — Life }
+60(60-69) to maximum Life
{ Prefix Modifier "Mazarine" (Tier: 3) — Mana }
+50(45-60) to maximum Mana
{ Prefix Modifier "Icy" (Tier: 8) — Damage, Elemental, Cold, Attack }
Adds 8(6-9) to 20(18-22) Cold damage to Attacks
{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute }
+12(9-12) to Strength
{ Suffix Modifier "of the Penguin" (Tier: 7) — Elemental, Cold, Resistance }
+15(11-15)% to Cold Resistance
{ Suffix Modifier "of the Worthy" (Tier: 2) }
20(15-20)% reduced Attribute Requirements
`;

const myThaiAmulet = `ชนิดไอเทม: สร้อย
ความหายาก: แรร์
Empyrean Idol
Stellar Amulet
--------
{ ม็อดพรีฟิกซ์ "Protective" (อันดับ: 7) — โล่พลังงาน }
โล่พลังงานสูงสุด 11(10-14)
`;

const myBow = `Item Class: Bows
Rarity: Rare
Oblivion Strike
Rider Bow
--------
Physical Damage: 36-61
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Item Level: 80
`;

type Line = [text: string, id: string, roll: number];

function listing(
  mods: { explicit?: Line[]; pseudo?: Array<[string, string]> },
  item: Record<string, unknown> = {},
): DisplayItem {
  const explicit = mods.explicit ?? [];
  const pseudo = mods.pseudo ?? [];
  return __testExports.parseFetchResult({
    item: {
      name: "",
      typeLine: "Ring",
      rarity: "Rare",
      identified: true,
      sockets: [],
      explicitMods: explicit.map(([text]) => text),
      pseudoMods: pseudo.map(([text]) => text),
      extended: {
        mods: {
          explicit: explicit.map(([, hash, roll]) => ({
            tier: "P1",
            magnitudes: [{ hash, min: String(roll), max: String(roll) }],
          })),
        },
        hashes: {
          explicit: explicit.map(([, hash], i) => [hash, [i]]),
          pseudo: pseudo.map(([, hash]) => [hash, null]),
        },
      },
      ...item,
    },
  } as unknown as Parameters<typeof __testExports.parseFetchResult>[0])!;
}

/** What each compared line of the listing says, in the listing's order. */
function compare(clipboard: string, theirs: DisplayItem) {
  const diffs = compareItems(parseClipboard(clipboard)._unsafeUnwrap(), theirs);
  return [
    ...(theirs.nameBlock ?? []),
    ...(theirs.explicitMods ?? []),
    ...(theirs.pseudoMods ?? []),
  ].flatMap((line) => {
    const diff = diffs.get(line);
    return diff ? [[line.text, diff.delta, diff.verdict]] : [];
  });
}

describe("comparing a listed item with mine", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("says by how much a shared stat is better, worse or the same", () => {
    const theirs = listing({
      explicit: [
        ["+92 to maximum Life", LIFE, 92],
        ["+45 to maximum Mana", MANA, 45],
        ["+12 to [Strength|Strength]", STRENGTH, 12],
      ],
    });
    expect(compare(myRing, theirs)).toEqual([
      // against implicit and explicit life added together
      ["+92 to maximum Life", 12, "better"],
      ["+45 to maximum Mana", -5, "worse"],
      ["+12 to Strength", 0, "same"],
    ]);
  });

  it("adds up their lines of one stat before comparing", () => {
    const theirs = listing({
      explicit: [
        ["+30 to maximum Life", LIFE, 30],
        ["+40 to maximum Life", LIFE, 40],
      ],
    });
    expect(compare(myRing, theirs)).toEqual([
      ["+40 to maximum Life", -10, "worse"],
    ]);
  });

  it("counts a larger reduction as better where lower is better", () => {
    const more = listing({
      explicit: [
        ["35% reduced Attribute Requirements", ATTRIBUTE_REQUIREMENTS, -35],
      ],
    });
    expect(compare(myRing, more)).toEqual([
      ["35% reduced Attribute Requirements", 15, "better"],
    ]);

    const raised = listing({
      explicit: [
        ["10% increased Attribute Requirements", ATTRIBUTE_REQUIREMENTS, 10],
      ],
    });
    expect(compare(myRing, raised)).toEqual([
      ["10% increased Attribute Requirements", 30, "worse"],
    ]);
  });

  it.each([
    {
      name: "a stat that hides its number in words",
      mine: "Loads 2 additional bolts",
      theirs: ["Loads an additional bolt", BOLTS, 1] as Line,
    },
    {
      name: "a stat whose sign the site and the item text disagree on",
      mine: "19(10-20)% less Movement Speed",
      theirs: ["19% less Movement Speed", LESS_SPEED, 20] as Line,
    },
  ])("gives no difference for $name", ({ mine, theirs }) => {
    const item = myRing + `{ Suffix Modifier "Test" (Tier: 1) }\n${mine}\n`;
    const listed = listing({
      explicit: [theirs, ["+70 to maximum Life", LIFE, 70]],
    });
    expect(compare(item, listed)).toEqual([
      ["+70 to maximum Life", -10, "worse"],
    ]);
  });

  it("counts a shorter Poison on you as better", () => {
    const mine = `{ Suffix Modifier "Test" (Tier: 1) }
20(15-20)% reduced Poison Duration on you
`;
    const theirs = listing({
      explicit: [["30% reduced Poison Duration on you", POISON, -30]],
    });
    expect(compare(myRing + mine, theirs)).toEqual([
      ["30% reduced Poison Duration on you", 10, "better"],
    ]);
  });

  it("compares a damage range by its average", () => {
    const theirs = listing({
      explicit: [
        ["Adds 10 to 24 [Cold|Cold] damage to Attacks", COLD_DAMAGE, 10],
      ],
    });
    expect(compare(myRing, theirs)).toEqual([
      ["Adds 10 to 24 Cold damage to Attacks", 3, "better"],
    ]);
  });

  it("leaves a stat only they have alone, and ignores one only I have", () => {
    const theirs = listing({
      explicit: [
        ["Adds 1 to 9 [Fire|Fire] Damage to Attacks", FIRE_DAMAGE, 1],
        ["+92 to maximum Life", LIFE, 92],
      ],
    });
    expect(compare(myRing, theirs)).toEqual([
      ["+92 to maximum Life", 12, "better"],
    ]);
  });

  it("says nothing when no stat matches or a line cannot be identified", () => {
    const other = listing({
      explicit: [["+5 to maximum Life", "explicit.stat_0", 5]],
    });
    expect(compare(myRing, other)).toEqual([]);

    const unidentified = listing(
      { explicit: [["+92 to maximum Life", LIFE, 92]] },
      { implicitMods: ["+30 to maximum Life"] },
    );
    expect(compare(myRing, unidentified)).toEqual([]);
  });

  it("compares the trade site's totals", () => {
    const theirs = listing({
      pseudo: [
        [
          "+22% total [Resistances|Elemental Resistance]",
          "pseudo.pseudo_total_elemental_resistance",
        ],
      ],
      explicit: [["+9% to [Resistances|Cold Resistance]", COLD_RESISTANCE, 9]],
    });
    expect(compare(myRing, theirs)).toEqual([
      ["+9% to Cold Resistance", -6, "worse"],
      ["+22% total Elemental Resistance", 7, "better"],
    ]);
  });

  it("compares DPS at 20% quality only when their item can reach it", () => {
    const weapon = {
      properties: [
        { name: "[Physical] Damage", values: [["36-61", 1]], type: 9 },
        { name: "Attacks per Second", values: [["1.30", 0]], type: 13 },
      ],
      extended: { dps: 80, pdps: 80, edps: 0 },
    };
    expect(compare(myBow, listing({}, weapon))).toEqual([
      ["item.total_dps", 10, "better"],
      ["item.physical_dps", 10, "better"],
      ["item.aps", 0.1, "better"],
    ]);
    expect(compare(myBow, listing({}, { ...weapon, corrupted: true }))).toEqual(
      [["item.aps", 0.1, "better"]],
    );
  });

  it("matches a Thai item with an English listing", async () => {
    setupTests({ language: "th" });
    await init("th");
    const theirs = listing({
      explicit: [["+31 to maximum Energy Shield", ENERGY_SHIELD, 31]],
    });
    expect(compare(myThaiAmulet, theirs)).toEqual([
      ["+31 to maximum Energy Shield", 20, "better"],
    ]);
  });
});
