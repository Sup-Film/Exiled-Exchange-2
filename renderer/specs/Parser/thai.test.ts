import { beforeEach, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { createTestCreateOptions } from "@specs/helper";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser/Parser";
import { ModifierType } from "@/parser/modifiers";
import { createFilters } from "@/web/price-check/filters/create-item-filters";
import { initUiModFilters } from "@/web/price-check/filters/create-stat-filters";

const rareAmulet = `ชนิดไอเทม: สร้อย
ความหายาก: แรร์
Empyrean Idol
Stellar Amulet
--------
{ ม็อดพรีฟิกซ์ "Spectre's" แตกร้าว (อันดับ: 5) — การหลบหลีก }
เพิ่มอัตราการหลบหลีก 23(21-26)%
{ ม็อดพรีฟิกซ์ "Protective" (อันดับ: 7) — โล่พลังงาน }
เพิ่มโล่พลังงานสูงสุด 11(10-14)%
{ ม็อดซัฟฟิกซ์ "of Disaster" สามานย์ (อันดับ: 4) — คริติคอล }
เพิ่มโอกาสปะทะคริติคอล 24(20-24)%
--------
ไอเทมแตกร้าว
`;

const uncutSpiritGem = `ความหายาก: เงินตรา
หินพลังวิญญาณหยาบ (เลเวล 19)
--------
เลเวล: 19
--------
เลเวลไอเทม: 19
`;

const skillGem = `ชนิดไอเทม: หินสกิล
ความหายาก: หิน
สวาปามอำมหิต
--------
บัฟ, มิเนียน, ยั่งยืน
เลเวล: 21 (augmented)
ค่าคุณภาพ: +20% (augmented)
--------
มีมลทิน
`;

const waystone = `ชนิดไอเทม: ศิลานำทาง
ความหายาก: แรร์
Grim Route
ศิลานำทาง (ระดับ 14)
--------
เลเวลมอนสเตอร์: 78
จำนวนสิทธิ์คืนชีพ: 2 (augmented)
ขนาดกองมอนสเตอร์: +10% (augmented)
--------
เลเวลไอเทม: 78
`;

const skillLevelAmulet = `ชนิดไอเทม: สร้อย
ความหายาก: แรร์
Empyrean Idol
Stellar Amulet
--------
{ ม็อดซัฟฟิกซ์ "of the Meteor" (อันดับ: 1) }
เลเวลของ สกิลดาวตก ทุกสกิล +2
`;

const newUnique = `ชนิดไอเทม: หน้าไม้
ความหายาก: ยูนิค
Gatecrasher
Sturdy Crossbow
--------
ความเสียหายกายภาพ: 12-70 (augmented)
โอกาสปะทะคริติคอล: 5.00%
จำนวนครั้งการโจมตีต่อวินาที: 1.45
--------
เลเวลไอเทม: 81
--------
ให้สกิล: จลนศาสตร์ล้นหลาม เลเวล 18
--------
{ ม็อดยูนิค — ความเสียหาย }
เสริมความเสียหาย กายภาพ 1 ถึง 45(41-52)
{ ม็อดยูนิค }
เพิ่มความเร็วในการรีโหลด 12(7-14)%
{ ม็อดยูนิค }
บรรจุลูกศร เพิ่มเติม 1 ดอก
{ ม็อดยูนิค }
โอกาสบล็อค +25%
`;

function parse(clipboard: string) {
  return parseClipboard(clipboard)._unsafeUnwrap();
}

describe("Parse Thai items", () => {
  beforeEach(async () => {
    setupTests({ language: "th" });
    await init("th");
  });

  it("reads fractured and desecrated markers after the mod name", () => {
    const item = parse(rareAmulet);

    expect(item.info.refName).toBe("Stellar Amulet");
    expect(item.newMods.map((mod) => mod.info)).toMatchObject([
      {
        generation: "prefix",
        type: ModifierType.Fractured,
        name: "Spectre's",
        tier: 5,
      },
      {
        generation: "prefix",
        type: ModifierType.Explicit,
        name: "Protective",
        tier: 7,
      },
      {
        generation: "suffix",
        type: ModifierType.Desecrated,
        name: "of Disaster",
        tier: 4,
      },
    ]);
    expect(item.isFractured).toBe(true);
    expect(item.unknownModifiers).toHaveLength(0);
  });

  it("reads a new unique whose skill the trade site does not list", () => {
    const item = parse(newUnique);

    expect(item.unknownModifiers).toEqual([]);
    // it has no art of its own yet, so it borrows its base type's
    expect(item.info.icon).toContain("/2HCrossbow03.png");

    const damage = initUiModFilters(item, {
      searchStatRange: 10,
      defaultAllSelected: false,
    }).find((filter) => filter.statRef === "Adds # to # Physical Damage")!;
    expect(damage.roll).toMatchObject({ value: 23, pair: [1, 45] });
  });

  it("parses an uncut gem that has no item class line", () => {
    const item = parse(uncutSpiritGem);

    expect(item.info.refName).toBe("Uncut Spirit Gem (Level 19)");
  });

  it("searches a skill gem by the name the trade site requires", () => {
    const item = parse(skillGem);
    expect(item.info.refName).toBe("Grim Feast");

    const opts = createTestCreateOptions();
    const localized = createFilters(item, { ...opts, useEn: false });
    expect(localized.searchExact).toMatchObject({
      baseType: "สวาปามอำมหิต",
      baseTypeTrade: "<size:37>{สวาปามอำมหิต}",
    });

    const english = createFilters(item, { ...opts, useEn: true });
    expect(english.searchExact.baseTypeTrade).toBe("Grim Feast");
  });

  it("parses waystone properties", () => {
    const item = parse(waystone);

    expect(item.mapTier).toBe(14);
    expect(item.mapRevives).toBe(2);
    expect(item.mapPackSize).toBe(10);
  });

  it("parses a granted skill level mod", () => {
    const item = parse(skillLevelAmulet);

    expect(item.unknownModifiers).toHaveLength(0);
    const [stat] = item.newMods.flatMap((mod) => mod.stats);
    expect(stat.stat.ref).toBe("# to Level of all # Skills");
    expect(stat.roll).toMatchObject({ value: 2, option: 37 });
  });
});
