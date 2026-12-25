import { ParsedItem, ItemRarity, ItemCategory } from "@/parser";
import { floorToBracket } from "../filters/create-item-filters";
import { ACCESSORY, ARMOUR, GEM, WEAPON } from "@/parser/meta";
import { TRADE_TAG_TO_REF } from "@/assets/data";
import { CONVERT_CURRENCY_REV } from "../trade/common";

export function getCurrencyDetailsId(id: string) {
  if (id in CONVERT_CURRENCY_REV) {
    id = CONVERT_CURRENCY_REV[id];
  }

  if (!TRADE_TAG_TO_REF.has(id)) {
    // setting to not a value to get correct type
    return { ns: "nan ns", name: "nan item", variant: undefined };
  }
  const refName = TRADE_TAG_TO_REF.get(id)!;
  return {
    ns: "ITEM",
    name: refName,
    variant: undefined,
  };
}

export function isValuableBasetype(item: ParsedItem): boolean {
  if (
    !(
      item.rarity === ItemRarity.Normal ||
      item.rarity === ItemRarity.Magic ||
      item.rarity === ItemRarity.Rare
    ) ||
    !item.category
  )
    return false;

  return (
    ACCESSORY.has(item.category) ||
    ARMOUR.has(item.category) ||
    WEAPON.has(item.category) ||
    item.category === ItemCategory.Quiver
  );
}

export function getDetailsId(item: ParsedItem) {
  if (item.category && GEM.has(item.category)) {
    return forSkillGem(item);
  }
  if (item.category === ItemCategory.Map) {
    return {
      ns: item.info.namespace,
      name: item.mapBlighted
        ? `${item.mapBlighted} ${item.info.refName}`
        : item.info.refName,
      variant: variant([
        `T${item.mapTier}`,
        item.rarity !== ItemRarity.Unique ? "Gen-18" : null,
      ]),
    };
  }
  if (item.rarity === ItemRarity.Unique) {
    return forUniqueItem(item);
  }
  if (item.category === ItemCategory.Tablet) {
    return {
      ns: item.info.namespace,
      name: item.info.refName,
      variant: variant([item.rarity ? item.rarity.toString() : ""]),
    };
  }
  if (isValuableBasetype(item)) {
    return forBasetype(item);
  }
  if (item.info.refName === "Filled Coffin") {
    const stat = item.statsByType[0];
    const t = {
      ns: item.info.namespace,
      name: stat.stat.ref.replace(
        "#",
        String(stat.sources[0].contributes?.value),
      ),
      variant: floorToBracket(item.itemLevel!, [1, 70, 80, 84]).toString(),
    };
    console.log(t);
    return t;
  }
  return {
    ns: item.info.namespace,
    name: item.info.refName,
    variant: undefined,
  };
}

function forSkillGem(item: ParsedItem) {
  let variant;
  // if (
  //   SPECIAL_SUPPORT_GEM.includes(item.info.refName) ||
  //   item.info.refName === "Portal" ||
  //   item.info.refName === "Brand Recall" ||
  //   item.info.refName === "Blood and Sand" ||
  //   item.gemLevel! >= 20
  // ) {
  //   variant += `${item.gemLevel}`;
  // } else {
  //   variant += "1";
  // }
  // if (
  //   item.quality &&
  //   !SPECIAL_SUPPORT_GEM.includes(item.info.refName) &&
  //   !(item.info.refName === "Brand Recall" && item.isCorrupted)
  //   // @TODO(poe.ninja blocking): !(item.info.refName === 'Blood and Sand' && item.isCorrupted)
  // ) {
  //   // Gem Q20 with up to 4xGCP (TODO: should this rule apply to corrupted gems?)
  //   const q = item.quality >= 16 && item.quality <= 20 ? 20 : item.quality;
  //   variant += `/${q}`;
  // }
  // if (item.isCorrupted && item.info.refName !== "Portal") {
  //   variant += "c";
  // }

  return {
    ns: item.info.namespace,
    name: item.info.refName,
    variant,
  };
}

function forBasetype(item: ParsedItem) {
  if (item.influences.length > 1) return;

  return {
    ns: item.info.namespace,
    name: item.info.refName,
    variant: variant([
      // item.itemLevel! >= 86 ? "86+" : String(item.itemLevel!),
      item.influences.length ? item.influences[0] : null,
    ]),
  };
}

function forUniqueItem(item: ParsedItem) {
  if (!item.info.unique) return;

  return {
    ns: item.info.namespace,
    name: item.info.refName,
    variant: variant([
      //   getUniqueVariant(item),
      item.category === ItemCategory.Flask
        ? null
        : item.category === ItemCategory.SanctumRelic
          ? "Relic"
          : item.info.unique.base,
      //   item.gemSockets?.linked ? `${item.gemSockets.linked}L` : null,
    ]),
  };
}

function variant(props: Array<string | null>): string | undefined {
  props = props.filter((p) => p != null);
  if (!props.length) return undefined;
  return props.join(", ");
}
