import { describe, it, expect } from "vitest";
import { computeDemandSurcharge } from "./demand-surcharge";

describe("computeDemandSurcharge (PRICE-1)", () => {
  it("is 0 below the 70% utilization threshold", () => {
    expect(computeDemandSurcharge(0, 100_000)).toBe(0);
    expect(computeDemandSurcharge(69, 100_000)).toBe(0);
    expect(computeDemandSurcharge(70, 100_000)).toBe(0);
  });

  it("scales linearly between 70% and 95% utilization", () => {
    // Halfway (82.5%) → half the max 25% → 12.5% of base.
    expect(computeDemandSurcharge(82.5, 100_000)).toBe(12_500);
  });

  it("is capped at 25% of base at or above 95% utilization", () => {
    expect(computeDemandSurcharge(95, 100_000)).toBe(25_000);
    expect(computeDemandSurcharge(100, 100_000)).toBe(25_000);
    expect(computeDemandSurcharge(150, 100_000)).toBe(25_000); // never exceeds the cap
  });

  it("is always a non-negative finite integer", () => {
    for (const pct of [-50, 0, 50, 70, 82.5, 95, 200]) {
      const surcharge = computeDemandSurcharge(pct, 100_000);
      expect(Number.isInteger(surcharge)).toBe(true);
      expect(surcharge).toBeGreaterThanOrEqual(0);
    }
  });

  it("is 0 for a zero or negative base price, never NaN/negative", () => {
    expect(computeDemandSurcharge(100, 0)).toBe(0);
    expect(computeDemandSurcharge(100, -500)).toBe(0);
  });
});
