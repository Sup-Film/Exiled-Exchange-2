import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostClipboard } from "../../../main/src/shortcuts/HostClipboard";
import { init } from "@/assets/data";
import { loadClientStrings } from "@/assets/client-string-loader";
import { parseClipboard } from "@/parser";
import { Host } from "@/web/background/IPC";
import { useLeagues } from "@/web/background/Leagues";
import { usePoeninja } from "@/web/background/Prices";
import { AppConfig } from "@/web/Config";
import { prepareMapStats } from "@/web/map-check/prepare-map-stats";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { Map8Mod, RareMap, RareMapFakeAllProps } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";

const clipboard = vi.hoisted(() => {
  let text = "";
  return {
    readText: () => text,
    writeText: (value: string) => {
      text = value;
    },
  };
});
vi.mock("../../../main/node_modules/electron/index.js", () => ({ clipboard }));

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
const FIRST_COPY_MS = 48;
const GIVE_UP_MS = 2000;

const respond = (routes: Record<string, unknown>) =>
  vi.mocked(Host.proxy).mockImplementation(async (url) => {
    const route = Object.keys(routes).find((end) => String(url).endsWith(end));
    const body = route ? routes[route] : { result: [] };
    return new Response(typeof body === "string" ? body : JSON.stringify(body));
  });

describe("reading the copied item", () => {
  const reader = () => new HostClipboard({ write: () => {} } as never);

  beforeEach(() => {
    setupTests();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(LANGUAGES)("accepts an item copied in %s", async (lang) => {
    const { ITEM_CLASS } = await loadClientStrings(lang);
    clipboard.writeText("");
    const read = reader().readItemText();
    const item = `${ITEM_CLASS}Rings\nline`;
    clipboard.writeText(item);
    await vi.advanceTimersByTimeAsync(FIRST_COPY_MS);
    await expect(read).resolves.toBe(item);
  });

  it("never returns the item that was copied before the key press", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), async (body) => {
        clipboard.writeText(`Item Class: Rings\n${body}`);
        const read = reader().readItemText();
        const outcome = expect(read).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
        await outcome;
      }),
      { seed: 40, numRuns: 50 },
    );
  });

  it("gives the player's own clipboard text back", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string().filter((text) => !text.startsWith("Item Class: ")),
        async (own) => {
          clipboard.writeText(own);
          const host = reader();
          host.updateOptions(true);
          const read = host.readItemText();
          clipboard.writeText("Item Class: Rings\n");
          await vi.advanceTimersByTimeAsync(FIRST_COPY_MS);
          await read;
          expect(clipboard.readText()).toBe(own);
        },
      ),
      { seed: 41, numRuns: 50 },
    );
  });
});

describe("league choice", () => {
  const listed = ["Standard", "Hardcore", "Fate", "HC Fate"];
  const chooseAfterLoad = async (leagueId: string) => {
    setupTests({ leagueId });
    respond({
      "data/leagues": { result: listed.map((id) => ({ id, text: id })) },
    });
    const leagues = useLeagues();
    await leagues.load();
    expect(leagues.error.value).toBeNull();
    return AppConfig().leagueId;
  };

  it("keeps a listed or private league", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.constantFrom(...listed),
          fc
            .tuple(fc.string(), fc.nat())
            .map(([name, id]) => `${name} (PL${id})`),
          fc.string().map((name) => `Ruthless ${name}`),
        ),
        async (league) => {
          expect(await chooseAfterLoad(league)).toBe(league);
        },
      ),
      { seed: 42, numRuns: 200 },
    );
  });

  it("replaces a league that has ended with a listed one", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc
          .string()
          .filter(
            (name) =>
              !listed.includes(name) &&
              !name.includes("Ruthless") &&
              !/\(PL\d+\)$/.test(name),
          ),
        async (league) => {
          expect(listed).toContain(await chooseAfterLoad(league));
        },
      ),
      { seed: 43, numRuns: 200 },
    );
  });
});

describe("poe.ninja prices", () => {
  const EXALTED_PER_DIVINE = 200;
  const name = fc
    .string({ minLength: 1, maxLength: 20 })
    .filter((text) => !/[{}"\\]/.test(text));

  const loadPrices = async (
    entries: Array<{ name: string; variant?: string; primaryValue: number }>,
  ) => {
    setupTests({ leagueId: "Standard" });
    AppConfig<PriceCheckWidget>("price-check")!.coreCurrency = "exalted";
    respond({
      "data/leagues": { result: [{ id: "Standard", text: "Standard" }] },
      "item-drop.json": [],
      "namespaceMap.json": {
        schemaVersion: 1,
        map: [{ ns: "GEM", cx: false, url: "gems", type: "Gems" }],
      },
      "overviewData.json": `{"core":{"rates":{"exalted":${EXALTED_PER_DIVINE},"chaos":10},"primary":"divine","secondary":"chaos"},"itemOverviews":[{"type":"Gems","lines":${JSON.stringify(
        entries.map((entry) => ({
          name: entry.name,
          variant: entry.variant,
          primaryValue: entry.primaryValue,
          sparkline: { totalChange: 0, data: [] },
        })),
      )}}]}`,
    });
    await useLeagues().load();
    const ninja = usePoeninja();
    ninja.queuePricesFetch();
    await vi.waitFor(() => expect(ninja.initialLoading()).toBe(false));
    return ninja;
  };

  it("finds each listed item by name, with or without a variant", async () => {
    await init("en");
    const entries = await fc.sample(
      fc.record({
        name,
        variant: fc.option(name, { nil: undefined }),
        primaryValue: fc.double({ min: 0.001, max: 100, noNaN: true }),
      }),
      { seed: 44, numRuns: 300 },
    );
    const unique = [
      ...new Map(entries.map((e) => [`${e.name}|${e.variant}`, e])).values(),
    ];
    const ninja = await loadPrices(unique);
    for (const entry of unique) {
      expect(
        ninja.findPriceByQuery({
          ns: "GEM",
          name: entry.name,
          variant: entry.variant,
        })?.primaryValue,
      ).toBe(entry.primaryValue);
    }

    await fc.assert(
      fc.property(fc.double({ min: 0, max: 1000, noNaN: true }), (divines) => {
        const price = ninja.autoCurrency(divines, true);
        expect(price.currency).toBe("exalted");
        expect(price.min).toBeCloseTo(divines * EXALTED_PER_DIVINE, 6);
      }),
      { seed: 45, numRuns: 500 },
    );
  });
});

describe("map check", () => {
  it.each([
    ["Map8Mod", Map8Mod],
    ["RareMap", RareMap],
    ["RareMapFakeAllProps", RareMapFakeAllProps],
  ])("lists every modifier of %s as its own row", async (_, map) => {
    setupTests();
    await init("en");
    const rows = prepareMapStats(parseClipboard(map.rawText)._unsafeUnwrap());
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.type)).toBe(true);
    const keys = rows.map((row) => `${row.matcher}${row.type}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
