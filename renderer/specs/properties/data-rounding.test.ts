import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { calcFlat, calcIncreased } from "@/parser/calc-q20";
import { percentRoll, roundRoll } from "@/web/price-check/filters/util";

const roll = fc.integer({ min: 1, max: 5000 });
const percent = fc.integer({ min: 0, max: 100 });

describe("search range around a roll", () => {
  it("contains the exact range and is at most one step wider", async () => {
    await fc.assert(
      fc.property(roll, percent, (value, pct) => {
        const low = percentRoll(value, -pct, Math.floor);
        const high = percentRoll(value, pct, Math.ceil);
        const exact = (value * pct) / 100;
        expect(low).toBeLessThanOrEqual(value - exact + 1e-9);
        expect(low).toBeGreaterThan(value - exact - 1 - 1e-9);
        expect(high).toBeGreaterThanOrEqual(value + exact - 1e-9);
        expect(high).toBeLessThan(value + exact + 1 + 1e-9);
      }),
      { seed: 30, numRuns: 5000 },
    );
  });

  it("keeps the roll itself at 0% for every whole roll from 1 to 5000", () => {
    for (let value = 1; value <= 5000; value++) {
      expect(percentRoll(value, 0, Math.floor)).toBe(value);
      expect(percentRoll(value, 0, Math.ceil)).toBe(value);
    }
  });

  it("keeps every roll from 0.01 to 99.99 with two decimals", () => {
    for (let hundredths = 1; hundredths < 10_000; hundredths++) {
      const value = hundredths / 100;
      expect(percentRoll(value, 0, Math.floor, 2)).toBe(value);
      expect(percentRoll(value, 0, Math.ceil, 2)).toBe(value);
      if (value < 2.3) expect(roundRoll(value, true)).toBe(value);
    }
  });
});

describe("removing and adding modifiers", () => {
  it("returns to the same number", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 30 }),
        (total, increased, quality) => {
          const base = calcFlat(total, increased, quality);
          expect(calcIncreased(base, increased, quality)).toBeCloseTo(total, 6);
          expect(base).toBeLessThanOrEqual(total);
        },
      ),
      { seed: 31, numRuns: 5000 },
    );
  });
});
