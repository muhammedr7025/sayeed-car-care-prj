import { describe, it, expect } from "vitest";
import { suggestTipPresets, MAX_TIP_PAISE } from "./tip-presets";

describe("suggestTipPresets", () => {
  it("offers 10 / 15 / 20% of the service total, rounded to the nearest ₹10", () => {
    // ₹3,800 service (380000 paise) → ₹380 / ₹570 / ₹760
    expect(suggestTipPresets(3800_00)).toEqual([380_00, 570_00, 760_00]);
  });

  it("rounds each preset to a whole ₹10", () => {
    // ₹2,499 (249900 paise) → 24990 / 37485 / 49980 paise → nearest ₹10
    expect(suggestTipPresets(2499_00)).toEqual([250_00, 370_00, 500_00]);
  });

  it("returns no presets for a zero or negative total", () => {
    expect(suggestTipPresets(0)).toEqual([]);
    expect(suggestTipPresets(-1)).toEqual([]);
  });

  it("dedupes when rounding collapses the tiers on a small total", () => {
    // ₹50 (5000 paise) → 500 / 750 / 1000 paise → all round to ₹10
    expect(suggestTipPresets(50_00)).toEqual([10_00]);
  });

  it("never suggests more than the max tip", () => {
    const presets = suggestTipPresets(50_000_00);
    expect(presets.every((p) => p <= MAX_TIP_PAISE)).toBe(true);
    expect(presets[presets.length - 1]).toBe(MAX_TIP_PAISE);
  });

  it("returns integers in ascending order", () => {
    const presets = suggestTipPresets(1234_00);
    expect(presets).toEqual([12_00 * 10, 19_00 * 10, 25_00 * 10]);
    expect(presets).toEqual([...presets].sort((a, b) => a - b));
    expect(presets.every((p) => Number.isInteger(p))).toBe(true);
  });
});
