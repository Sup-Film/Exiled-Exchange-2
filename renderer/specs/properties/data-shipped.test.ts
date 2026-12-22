import fs from "fs";
import path from "path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  init,
  ITEM_BY_REF,
  ITEM_BY_TRANSLATED,
  loadForLang,
  STAT_BY_MATCH_STR_V2,
  STAT_BY_REF_V2,
  UNIQUE_NS_NAMES,
  type BaseType,
  type Stat,
  type StatOrGroup,
  type TranslationDict,
} from "@/assets/data";
import { loadClientStrings } from "@/assets/client-string-loader";
import "@/web/price-check/filters/create-presets";
import { setupTests } from "@specs/vitest.setup";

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

function records<T>(lang: string, file: "items" | "stats"): T[] {
  return fs
    .readFileSync(
      path.join(__dirname, `../../public/data/${lang}/${file}.ndjson`),
      "utf8",
    )
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

const named = (items: BaseType[]) => items.filter((item) => item.refName);
const statsOf = (record: StatOrGroup): Stat[] =>
  "stats" in record ? record.stats : [record];
const allStats = (lang: string) =>
  records<StatOrGroup>(lang, "stats").flatMap(statsOf);
const namesResolvingElsewhere = (lang: string) =>
  named(records<BaseType>(lang, "items"))
    .filter(
      (item) =>
        !ITEM_BY_TRANSLATED(item.namespace, item.name)?.some(
          (found) => found.refName === item.refName,
        ),
    )
    .map((item) => item.refName);
const matchersResolvingElsewhere = (lang: string) =>
  allStats(lang).flatMap((stat) =>
    stat.matchers
      .map((matcher) => matcher.advanced ?? matcher.string)
      .filter((text) => {
        const found = STAT_BY_MATCH_STR_V2(text);
        return !found || !statsOf(found).some((s) => s.ref === stat.ref);
      }),
  );
const capturesOf = (pattern: RegExp) => {
  const match = new RegExp(`${pattern.source}|`).exec("")!;
  return { count: match.length, names: Object.keys(match.groups ?? {}) };
};

beforeAll(() => setupTests());

describe("references from code to data", () => {
  it("finds every stat the filters ask for by name", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await init("en");
    const complaints = log.mock.calls
      .flat()
      .filter((line) => String(line).startsWith("Cannot find stat"));
    log.mockRestore();
    expect(complaints).toEqual([]);
  });
});

describe.each(LANGUAGES)("shipped data: %s", (lang) => {
  beforeAll(async () => {
    setupTests();
    await loadForLang(lang);
  });

  it("finds every item by its English name", () => {
    const missing = named(records<BaseType>(lang, "items")).filter(
      (item) =>
        ITEM_BY_REF(item.namespace, item.refName)?.[0]?.refName !==
        item.refName,
    );
    expect(missing).toEqual([]);
  });

  it("finds every stat by its English text", () => {
    const missing = allStats(lang).filter((stat) => {
      const found = STAT_BY_REF_V2(stat.ref);
      return !found || !statsOf(found).some((s) => s.ref === stat.ref);
    });
    expect(missing).toEqual([]);
  });

  it("covers the same items as English", () => {
    const refs = (l: string) =>
      new Set(
        named(records<BaseType>(l, "items")).map(
          (item) => `${item.namespace}::${item.refName}`,
        ),
      );
    expect(refs(lang)).toEqual(refs("en"));
  });

  it("has every client string, with regexes that compile and capture", async () => {
    const [english, translated]: TranslationDict[] = await Promise.all([
      loadClientStrings("en"),
      loadClientStrings(lang),
    ]);
    expect(Object.keys(translated).toSorted()).toEqual(
      Object.keys(english).toSorted(),
    );
    const other = new Map<string, unknown>(Object.entries(translated));
    for (const [key, value] of Object.entries(english)) {
      const counterpart = other.get(key);
      if (!(value instanceof RegExp)) continue;
      expect(counterpart, key).toBeInstanceOf(RegExp);
      if (!(counterpart instanceof RegExp)) continue;
      const theirs = capturesOf(counterpart);
      expect(theirs.count, key).toBeGreaterThanOrEqual(capturesOf(value).count);
      expect(theirs.names, key).toEqual(
        expect.arrayContaining(capturesOf(value).names),
      );
    }
  });
});

describe("translated text identifies one record", () => {
  it.each(["en"])("%s item names", async (lang) => {
    await loadForLang(lang);
    expect(namesResolvingElsewhere(lang)).toEqual([]);
  });

  it.each(["en", "ru", "pt", "fr"])("%s stat lines", async (lang) => {
    await loadForLang(lang);
    expect(matchersResolvingElsewhere(lang)).toEqual([]);
  });

  it("opens every item by its Thai name", async () => {
    await loadForLang("th");
    expect(namesResolvingElsewhere("th")).toEqual([]);
  });

  it.fails.each(["ru", "cmn-Hant", "ko", "ja", "de", "es", "pt", "fr"])(
    "COUNTEREXAMPLE: %s gives two items the same name",
    async (lang) => {
      await loadForLang(lang);
      expect(namesResolvingElsewhere(lang)).toEqual([]);
    },
  );

  it.fails.each(["cmn-Hant", "ko", "ja", "de", "es", "th"])(
    "COUNTEREXAMPLE: %s has stat lines that open another stat",
    async (lang) => {
      await loadForLang(lang);
      expect(matchersResolvingElsewhere(lang)).toEqual([]);
    },
  );
});

describe("data completeness", () => {
  it.each(LANGUAGES.filter((lang) => lang !== "cmn-Hant"))(
    "%s covers every English stat",
    (lang) => {
      const refs = new Set(allStats(lang).map((stat) => stat.ref));
      expect(allStats("en").filter((stat) => !refs.has(stat.ref))).toEqual([]);
    },
  );

  it.fails("COUNTEREXAMPLE: Traditional Chinese lacks some stats", () => {
    const refs = new Set(allStats("cmn-Hant").map((stat) => stat.ref));
    expect(allStats("en").filter((stat) => !refs.has(stat.ref))).toEqual([]);
  });

  it.fails(
    "COUNTEREXAMPLE: the unique list contains items without a name",
    async () => {
      await loadForLang("en");
      expect([...UNIQUE_NS_NAMES()]).not.toContain("undefined");
    },
  );

  it.fails(
    "COUNTEREXAMPLE: one base name has two armour values and only the first is used",
    async () => {
      await loadForLang("en");
      const boots = records<BaseType>("en", "items").filter(
        (item) => item.refName === "Studded Boots",
      );
      expect(boots).toHaveLength(2);
      expect(ITEM_BY_REF("ITEM", "Studded Boots")).toEqual(boots);
    },
  );
});
