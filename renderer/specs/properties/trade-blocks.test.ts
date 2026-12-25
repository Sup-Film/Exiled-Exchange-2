import fs from "fs";
import os from "os";
import path from "path";
import * as fc from "fast-check";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restrictedSeconds } from "../../../ipc/rate-limit";
import { TradeBlocks } from "../../../main/src/host-files/TradeBlocks";

let dir: string;
let file: string;

beforeEach(() => {
  vi.useFakeTimers();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-blocks-"));
  file = path.join(dir, "apt-data", "trade-blocks.json");
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true });
});

it("remembers after a restart exactly the time that is left", () => {
  new TradeBlocks(file).add("search", 1800);

  vi.setSystemTime(Date.now() + 1_799_000);
  expect(new TradeBlocks(file).secondsLeft("search")).toBe(1);
  expect(new TradeBlocks(file).secondsLeft("fetch")).toBe(0);

  vi.setSystemTime(Date.now() + 1000);
  expect(new TradeBlocks(file).secondsLeft("search")).toBe(0);
});

it("keeps the longer block when a shorter one follows", () => {
  const blocks = new TradeBlocks(file);
  blocks.add("search", 300);
  blocks.add("search", 60);
  expect(new TradeBlocks(file).secondsLeft("search")).toBe(300);
});

it("does not lock the player out when the clock was set back", () => {
  new TradeBlocks(file).add("search", 60);
  vi.setSystemTime(Date.now() - 365 * 86_400_000);
  expect(new TradeBlocks(file).secondsLeft("search")).toBe(0);
});

it.each(["", "null", "{", "[]"])("starts without blocks from %j", (text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  expect(new TradeBlocks(file).secondsLeft("search")).toBe(0);
});

it("tells the three kinds of trade requests from all others", () => {
  const at = (url: string) => TradeBlocks.kindOf(`/proxy/${url}`);
  expect(at("th.pathofexile.com/api/trade2/search/Standard")).toBe("search");
  expect(at("th.pathofexile.com/api/trade2/exchange/HC%20A")).toBe("exchange");
  expect(at("th.pathofexile.com/api/trade2/fetch/a,b?query=c")).toBe("fetch");
  expect(at("th.pathofexile.com/api/trade2/data/leagues")).toBeUndefined();
});

it("reads the longest restriction among all rules and Retry-After", async () => {
  const rule = fc.record({
    name: fc.constantFrom("Ip", "Account", "Client"),
    restricted: fc.array(fc.nat(3600), { minLength: 1, maxLength: 3 }),
  });
  await fc.assert(
    fc.property(
      fc.uniqueArray(rule, { selector: (r) => r.name }),
      fc.option(fc.nat(3600)),
      (rules, retryAfter) => {
        const headers = new Headers({
          "x-rate-limit-rules": rules.map((r) => r.name).join(","),
        });
        for (const { name, restricted } of rules) {
          headers.set(
            `X-Rate-Limit-${name}-State`,
            restricted.map((s) => `9:10:${s}`).join(","),
          );
        }
        if (retryAfter != null) headers.set("Retry-After", String(retryAfter));
        expect(restrictedSeconds((name) => headers.get(name))).toBe(
          Math.max(0, retryAfter ?? 0, ...rules.flatMap((r) => r.restricted)),
        );
      },
    ),
    { seed: 32 },
  );
  expect(restrictedSeconds(() => null)).toBe(0);
});
