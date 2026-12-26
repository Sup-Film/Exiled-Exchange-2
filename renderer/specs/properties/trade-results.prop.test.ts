import * as fc from "fast-check";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { init } from "@/assets/data";
import {
  requestResults,
  requestTradeResultList,
  type DisplayItemLine,
} from "@/web/price-check/trade/pathofexile-trade";
import { Host } from "@/web/background/IPC";
import type * as TradeCommon from "@/web/price-check/trade/common";
import { AppConfig } from "@/web/Config";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { setupTests } from "@specs/vitest.setup";
import { BASES, itemText, priceCheck, requestFor } from "./arb-trade";

vi.mock("@/web/background/IPC", () => ({ Host: { proxy: vi.fn() } }));
// the shared config mock has no trade host
vi.mock("@/web/price-check/trade/common", async (importOriginal) => ({
  ...(await importOriginal<typeof TradeCommon>()),
  getTradeEndpoint: () => "https://trade.test",
}));

const RUN = { seed: 20261222, numRuns: 60 };

const limitHeaders = (window: number) => ({
  "x-rate-limit-rules": "account",
  "x-rate-limit-account": `1000:${window}:60`,
  "x-rate-limit-account-state": `0:${window}:0`,
});

/** the trade site answers every request with `body`, allowing 1000 calls a window */
function siteAnswers(body: unknown, headers = limitHeaders(1)) {
  vi.mocked(Host.proxy)
    .mockReset()
    .mockImplementation(
      async () => new Response(JSON.stringify(body), { headers }),
    );
}

let fetched = 0;

/** one listing as the fetch endpoint returns it, under a fresh (uncached) id */
async function listing(
  item: Record<string, unknown>,
  offer: Record<string, unknown> = {},
) {
  const id = `result-${(fetched += 1)}`;
  siteAnswers({
    result: [
      null,
      {
        id,
        item: { w: 1, h: 1, icon: "", rarity: "Rare", sockets: [], ...item },
        listing: {
          indexed: "2026-01-01T00:00:00Z",
          account: { name: "seller", lastCharacterName: "char" },
          ...offer,
        },
      },
    ],
  });
  const results = await requestResults("query", [id], { accountName: "me" });
  expect(results.map((r) => r.id)).toEqual([id]);
  return results[0];
}

const optional = <T>(arb: fc.Arbitrary<T>) =>
  fc.option(arb, { nil: undefined });

beforeAll(async () => {
  setupTests();
  AppConfig<PriceCheckWidget>("price-check")!.apiLatencySeconds = 2;
  await init("en");
});

describe("listing facts", () => {
  it("marks a listing as instant buyout exactly when it carries a fee", async () => {
    await fc.assert(
      fc.asyncProperty(optional(fc.nat(100000)), async (fee) => {
        const result = await listing({}, { fee });
        expect(result.isInstantBuyout).toBe(fee !== undefined);
      }),
      RUN,
    );
  });

  it("shows the item level the properties state, else the ilvl field", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 100 }),
        optional(fc.integer({ min: 1, max: 100 })),
        async (ilvl, stated) => {
          const result = await listing({
            ilvl,
            properties: stated
              ? [{ type: 78, values: [[String(stated), 0]] }]
              : undefined,
          });
          expect(result.itemLevel).toBe(String(stated ?? ilvl));
        },
      ),
      RUN,
    );
  });

  it("counts gem sockets from the item or what is socketed in it, if anything", async () => {
    await fc.assert(
      fc.asyncProperty(
        optional(fc.integer({ min: 1, max: 5 })),
        optional(
          fc.array(optional(fc.integer({ min: 1, max: 5 })), { maxLength: 1 }),
        ),
        async (own, socketed) => {
          const sockets = (n: number) => Array<string>(n).fill("W");
          const result = await listing({
            gemSockets: own === undefined ? undefined : sockets(own),
            socketedItems: socketed?.map((n) =>
              n === undefined ? {} : { gemSockets: sockets(n) },
            ),
          });
          expect(result.gemSockets).toBe(own ?? socketed?.[0]);
        },
      ),
      RUN,
    );
  });
});

const MOD_BLOCKS = [
  "enchantMods",
  "runeMods",
  "implicitMods",
  "fracturedMods",
  "explicitMods",
  "craftedMods",
  "desecratedMods",
  "mutatedMods",
  "pseudoMods",
] as const;

/** trade text markup: "[Key|Shown]" shows the second part, "[Shown]" itself */
const arbModLine = fc
  .tuple(
    fc.nat(500),
    fc.constantFrom(
      ["[Strength]", "Strength"],
      ["[Resistances|Fire Resistance]", "Fire Resistance"],
      ["[Attack|Attack] Speed", "Attack Speed"],
      ["maximum Life", "maximum Life"],
    ),
  )
  .map(([n, [raw, shown]]) => ({
    raw: `+${n} to ${raw}`,
    shown: `+${n} to ${shown}`,
    tier: `P${(n % 9) + 1}`,
  }));

describe("item tooltip", () => {
  it("shows every modifier line of every block, in either wire format", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record(
          Object.fromEntries(
            MOD_BLOCKS.map((block) => [
              block,
              fc.array(arbModLine, { maxLength: 3 }),
            ]),
          ),
        ),
        fc.constantFrom("text", "described", "described with tiers"),
        async (blocks, format) => {
          const wire = Object.fromEntries(
            Object.entries(blocks).map(([block, lines]) => [
              block,
              lines.map((line) => {
                if (format === "text") return line.raw;
                const mods =
                  format === "described"
                    ? undefined
                    : [{ tier: line.tier, magnitudes: [] }];
                return { description: line.raw, hash: "stat", mods };
              }),
            ]),
          );
          const { displayItem } = await listing(wire);
          const parsed: Partial<
            Record<(typeof MOD_BLOCKS)[number], DisplayItemLine[]>
          > = displayItem!;
          for (const block of MOD_BLOCKS) {
            expect(
              parsed[block]!.map((l) => [l.text, l.tier]),
              block,
            ).toEqual(
              blocks[block].map((l) => [
                l.shown,
                format === "described with tiers" ? l.tier : undefined,
              ]),
            );
          }
        },
      ),
      RUN,
    );
  });

  it("shows one unrevealed line for each veiled modifier", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom("Prefix", "Suffix"), { maxLength: 4 }),
        fc.boolean(),
        async (sides, described) => {
          const { displayItem } = await listing({
            veiledMods: sides.map((side) =>
              described
                ? { description: `${side} Veiled`, hash: "veiled" }
                : `${side} Veiled`,
            ),
          });
          expect(displayItem!.veiledMods!.map((l) => l.text)).toEqual(
            sides.map((side) => `Unrevealed ${side}`),
          );
        },
      ),
      RUN,
    );
  });

  it("tags the states the item is in", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          unidentified: fc.boolean(),
          tier: optional(fc.integer({ min: 1, max: 5 })),
          corrupted: fc.boolean(),
          twice: fc.boolean(),
          duplicated: fc.boolean(),
          sanctified: fc.boolean(),
        }),
        async (s) => {
          const { displayItem } = await listing({
            identified: !s.unidentified,
            unidentifiedTier: s.tier,
            corrupted: s.corrupted || s.twice || undefined,
            doubleCorrupted: s.twice || undefined,
            duplicated: s.duplicated || undefined,
            sanctified: s.sanctified || undefined,
          });
          const wanted: string[] = [];
          if (s.unidentified)
            wanted.push(
              s.tier ? `Unidentified (Tier ${s.tier})` : "item.unidentified",
            );
          if (s.twice) wanted.push("item.twice_corrupted");
          else if (s.corrupted) wanted.push("item.corrupted");
          if (s.duplicated) wanted.push("item.mirrored");
          if (s.sanctified) wanted.push("item.sanctified");
          expect(displayItem!.itemTags!.map((t) => t.text)).toEqual(wanted);
        },
      ),
      RUN,
    );
  });

  it("shows each granted skill with its level", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 1, max: 20 }), { maxLength: 2 }),
        async (levels) => {
          const { displayItem } = await listing({
            grantedSkills: levels.map((level) => ({
              name: "Grants Skill",
              values: [[`Level ${level} [Spark]`, 0]],
            })),
          });
          expect(
            displayItem!.grantSkill!.map((l) => `${l.text}${l.value}`),
          ).toEqual(levels.map((l) => `Grants Skill: Level ${l} Spark`));
        },
      ),
      RUN,
    );
  });
});

describe("talking to the trade site", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const ring = () => {
    const { item, preset } = priceCheck(
      itemText({ ...BASES.ring, rarity: "Magic", itemLevel: 80 }),
    );
    return requestFor(preset, item);
  };
  let league = 0;

  it("asks only the search endpoint for a search", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom("Standard", "Hardcore", "Fate of the Vaal"),
        async (name) => {
          const leagueId = `${name}-${(league += 1)}`;
          const answer = { id: "abc", result: ["r1"], total: 1 };
          siteAnswers(answer);
          const body = ring();
          expect(await requestTradeResultList(body, leagueId)).toEqual(answer);
          const calls = vi.mocked(Host.proxy).mock.calls;
          expect(calls.length).toBe(1);
          expect(calls[0][0]).toMatch(
            new RegExp(`/api/trade2/search/${leagueId}$`),
          );
          expect(JSON.parse(String(calls[0][1]?.body))).toEqual(body);
        },
      ),
      RUN,
    );
  });

  it("repeats a search from cache for five minutes, whatever the rate limit window", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 3600 }),
        fc.integer({ min: 0, max: 298 }),
        async (window, later) => {
          vi.useFakeTimers();
          const leagueId = `cached-${(league += 1)}`;
          siteAnswers(
            { id: "abc", result: [], total: 0 },
            limitHeaders(window),
          );
          const body = ring();
          await requestTradeResultList(body, leagueId);
          await vi.advanceTimersByTimeAsync(later * 1000);
          await requestTradeResultList(body, leagueId);
          expect(vi.mocked(Host.proxy).mock.calls.length).toBe(1);
          await vi.advanceTimersByTimeAsync((301 - later) * 1000);
          await requestTradeResultList(body, leagueId);
          expect(vi.mocked(Host.proxy).mock.calls.length).toBe(2);
          await vi.runAllTimersAsync();
          vi.useRealTimers();
        },
      ),
      { ...RUN, numRuns: 30 },
    );
  });
});
