import fs from "fs";
import path from "path";
import { beforeAll, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { AUGMENT_DATA_BY_AUGMENT, init, type BaseType } from "@/assets/data";
import { parseClipboard } from "@/parser/Parser";

const LANGUAGES = [
  "en",
  "ru",
  "cmn-Hant",
  "ko",
  "ja",
  "de",
  "es",
  "pt",
  "fr",
  "th",
];

const CLIENT = {
  en: {
    itemClass: "Item Class: ",
    rarity: "Rarity: ",
    normal: "Normal",
    currency: "Currency",
    unique: "Unique",
    stackSize: "Stack Size: ",
    itemLevel: "Item Level: ",
    unidentified: "Unidentified",
  },
  th: {
    itemClass: "ชนิดไอเทม: ",
    rarity: "ความหายาก: ",
    normal: "ปกติ",
    currency: "เงินตรา",
    unique: "ยูนิค",
    stackSize: "ขนาดกอง: ",
    itemLevel: "เลเวลไอเทม: ",
    unidentified: "ยังไม่ได้ตรวจสอบ",
  },
};

type Language = keyof typeof CLIENT;
type Names = Record<Language, string>;

const STACKABLE: Names = { en: "Stackable Currency", th: "เงินตรารวมกองได้" };
const AUGMENT: Names = { en: "Augment", th: "วัตถุฝัง" };

const CURRENCY: Array<[itemClass: Names, name: Names]> = [
  [AUGMENT, { en: "Bat Idol", th: "เทวรูปค้างคาว" }],
  [AUGMENT, { en: "Lesser Tempered Rune", th: "อักขระคงทนชั้นต่ำ" }],
  [AUGMENT, { en: "Tempered Rune", th: "อักขระคงทน" }],
  [AUGMENT, { en: "Greater Tempered Rune", th: "อักขระคงทนชั้นสูง" }],
  [AUGMENT, { en: "Lesser Charging Rune", th: "อักขระชาร์จชั้นต่ำ" }],
  [STACKABLE, { en: "Bloodbound Essence", th: "เอสเซนส์กรำเลือด" }],
  [STACKABLE, { en: "Essence of the Sanguar", th: "เอสเซนส์แห่งแซงกัวร์" }],
  [STACKABLE, { en: "Gold", th: "ทอง" }],
  [STACKABLE, { en: "Mark of Silas", th: "รอยประทับแห่งไซลัส" }],
  [STACKABLE, { en: "Starlit Ore", th: "แร่แสงดารา" }],
  [
    STACKABLE,
    { en: "Thaumaturgic Flux (Level 5)", th: "มนต์มณีไหลเวียน (เลเวล 5)" },
  ],
  [
    STACKABLE,
    { en: "Thaumaturgic Flux (Level 6)", th: "มนต์มณีไหลเวียน (เลเวล 6)" },
  ],
  [
    STACKABLE,
    { en: "Thaumaturgic Flux (Level 7)", th: "มนต์มณีไหลเวียน (เลเวล 7)" },
  ],
];

const CLASSES = {
  amulet: { en: "Amulets", th: "สร้อย" },
  belt: { en: "Belts", th: "เข็มขัด" },
  body: { en: "Body Armours", th: "เสื้อเกราะ" },
  crossbow: { en: "Crossbows", th: "หน้าไม้" },
  gloves: { en: "Gloves", th: "ถุงมือ" },
  helmet: { en: "Helmets", th: "หมวก" },
  mace: { en: "One Hand Maces", th: "กระบองมือเดียว" },
  ring: { en: "Rings", th: "แหวน" },
  sword: { en: "One Hand Swords", th: "ดาบมือเดียว" },
  tablet: { en: "Tablet", th: "แผ่นหิน" },
  talisman: { en: "Talismans", th: "เครื่องราง" },
  twoHandSword: { en: "Two Hand Swords", th: "ดาบสองมือ" },
  wand: { en: "Wands", th: "ไม้กายสิทธิ์" },
};

const NEW_BASES: Array<[itemClass: Names, base: string]> = [
  [CLASSES.twoHandSword, "Primordial Blade"],
  [CLASSES.crossbow, "Runeforged Sturdy Crossbow"],
  [CLASSES.wand, "Torture Wand"],
];

// unique names are English in the Thai client
const UNIQUES: Array<[itemClass: Names, name: string, bases: string[]]> = [
  [CLASSES.tablet, "Anoint in Blood", ["Irradiated Tablet"]],
  [CLASSES.twoHandSword, "Echo of Kalandra", ["Primordial Blade"]],
  [CLASSES.ring, "Eshtera's Path", ["Ring"]],
  [
    CLASSES.crossbow,
    "Gatecrasher",
    ["Sturdy Crossbow", "Runeforged Sturdy Crossbow"],
  ],
  [CLASSES.mace, "Goldshaper", ["Construct Hammer"]],
  [CLASSES.wand, "Graveturn Bell", ["Torture Wand"]],
  [
    CLASSES.helmet,
    "Horns of Brynden",
    ["Rusted Greathelm", "Runemastered Rusted Greathelm"],
  ],
  [CLASSES.belt, "Molten Tenet", ["Plate Belt"]],
  [
    CLASSES.gloves,
    "Pledge of Absolution",
    ["Burnished Gauntlets", "Runemastered Burnished Gauntlets"],
  ],
  [CLASSES.sword, "Requiem", ["Dark Blade"]],
  [CLASSES.body, "Reverie", ["Shaman Mantle", "Runemastered Shaman Mantle"]],
  [CLASSES.ring, "Safrin's Resolve", ["Ring"]],
  [CLASSES.sword, "Silver Wolves Heirloom", ["Shortsword"]],
  [CLASSES.body, "The Biting Gale", ["Full Plate", "Runemastered Full Plate"]],
  [
    CLASSES.body,
    "Vow of Naoma",
    ["Wayfarer Jacket", "Runemastered Wayfarer Jacket"],
  ],
  [CLASSES.ring, "Zaida's Longevity", ["Ring"]],
  [CLASSES.talisman, "Zalatl's Ire", ["Condemned Talisman"]],
];

const VARIANTS = UNIQUES.flatMap(([itemClass, name, bases]) =>
  bases.map((base) => ({ itemClass, name, base })),
);

function clipboard(...sections: string[][]) {
  return sections.map((lines) => `${lines.join("\n")}\n`).join("--------\n");
}

function parsed(text: string) {
  const item = parseClipboard(text)._unsafeUnwrap();
  return {
    refName: item.info.refName,
    namespace: item.info.namespace,
    base: item.info.unique?.base,
    isUnidentified: item.isUnidentified,
  };
}

describe.each<Language>(["en", "th"])("added items in %s", (lang) => {
  const client = CLIENT[lang];
  const header = (itemClass: Names, rarity: string, ...names: string[]) => [
    client.itemClass + itemClass[lang],
    client.rarity + rarity,
    ...names,
  ];
  const itemLevel = [`${client.itemLevel}80`];
  // the Thai client keeps most equipment base names in English
  const baseName = (base: string) =>
    lang === "th" && base === "Irradiated Tablet" ? "แผ่นหินอาบรังสี" : base;

  beforeAll(async () => {
    setupTests({ language: lang });
    await init(lang);
  });

  it.each(CURRENCY)("reads %o", (itemClass, name) => {
    const text = clipboard(header(itemClass, client.currency, name[lang]), [
      `${client.stackSize}1/10`,
    ]);

    expect(parsed(text)).toMatchObject({
      refName: name.en,
      namespace: "ITEM",
    });
  });

  it.each(NEW_BASES)("reads the base %o %s", (itemClass, base) => {
    const text = clipboard(
      header(itemClass, client.normal, baseName(base)),
      itemLevel,
    );

    expect(parsed(text)).toMatchObject({ refName: base, namespace: "ITEM" });
  });

  it.each(VARIANTS)(
    "reads an identified $name on $base",
    ({ itemClass, name, base }) => {
      const text = clipboard(
        header(itemClass, client.unique, name, baseName(base)),
        itemLevel,
      );

      expect(parsed(text)).toMatchObject({
        refName: name,
        namespace: "UNIQUE",
        base,
      });
    },
  );

  it.each(VARIANTS)(
    "reads an unidentified $name on $base",
    ({ itemClass, base }) => {
      const text = clipboard(
        header(itemClass, client.unique, baseName(base)),
        itemLevel,
        [client.unidentified],
      );

      expect(parsed(text)).toMatchObject({
        refName: base,
        namespace: "ITEM",
        isUnidentified: true,
      });
    },
  );

  it("loads the effects of the added runes", () => {
    const effects = (rune: string) =>
      AUGMENT_DATA_BY_AUGMENT[rune]?.map((line) => [
        line.id,
        line.values,
        line.categories.length,
      ]);
    const added = "rune.stat_1940865751";
    const thorns = "rune.stat_2881298780";

    expect(effects("Lesser Tempered Rune")).toEqual([
      [added, [3, 4], 14],
      [thorns, [6, 9], 7],
    ]);
    expect(effects("Tempered Rune")).toEqual([
      [added, [6, 9], 14],
      [thorns, [14, 21], 7],
    ]);
    expect(effects("Greater Tempered Rune")).toEqual([
      [added, [9, 12], 14],
      [thorns, [31, 52], 7],
    ]);
    expect(effects("Lesser Charging Rune")).toEqual([
      ["rune.stat_2392260628", [8], 7],
    ]);
  });
});

describe.each(LANGUAGES)("added records in %s", (lang) => {
  const records = fs
    .readFileSync(
      path.join(__dirname, `../../public/data/${lang}/items.ndjson`),
      "utf8",
    )
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as BaseType);
  const added: Array<
    [namespace: BaseType["namespace"], refName: string, bases: unknown[]]
  > = [
    ...[...CURRENCY.map(([, name]) => name.en), ...NEW_BASES.map(([, b]) => b)]
      .sort()
      .map((ref): ["ITEM", string, unknown[]] => ["ITEM", ref, [undefined]]),
    ...UNIQUES.map(([, name, bases]): ["UNIQUE", string, unknown[]] => [
      "UNIQUE",
      name,
      bases,
    ]),
  ];

  it("leaves every added name pointing at one item", () => {
    for (const [namespace, refName, bases] of added) {
      const same = records.filter(
        (r) => r.namespace === namespace && r.refName === refName,
      );
      expect(same.map((r) => r.unique?.base)).toEqual(bases);

      const sharingName = records.filter(
        (r) => r.namespace === namespace && r.name === same[0].name,
      );
      expect(sharingName.map((r) => r.refName)).toEqual(
        bases.map(() => refName),
      );
    }
  });
});
