import { beforeEach, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { GEM_NS_NAMES, init, UNIQUE_NS_NAMES } from "@/assets/data";
import { findItems } from "@/web/item-search/search";

describe("item search", () => {
  beforeEach(async () => {
    setupTests();
    await init("th");
  });

  // Thai names have no spaces between words
  it("finds a Thai name by a part inside it", () => {
    const found = findItems({
      search: "ปามอำมหิต",
      namespace: "GEM",
      itemNames: GEM_NS_NAMES,
    });

    expect(found && found.map((item) => item.name)).toContain("สวาปามอำมหิต");
  });

  it("lists every unique that shares a translated name once", async () => {
    await init("cmn-Hant");
    const found = findItems({
      search: "死亡之聲",
      namespace: "UNIQUE",
      itemNames: UNIQUE_NS_NAMES,
    });

    // Deathrattle has one record for each of its two bases
    expect(found && found.map((item) => item.refName).sort()).toEqual([
      "Death Articulated",
      "Deathrattle",
      "Deathrattle",
    ]);
  });
});
