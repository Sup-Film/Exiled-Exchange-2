import { beforeEach, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { GEM_NS_NAMES, init } from "@/assets/data";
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
});
