import { describe, it, expect } from "vitest";
import { estimateEta } from "./eta";

// Koramangala -> Indiranagar, Bengaluru — roughly 5.1km apart.
const koramangala = { lat: 12.9352, lng: 77.6245 };
const indiranagar = { lat: 12.9784, lng: 77.6408 };

describe("estimateEta", () => {
  it("matches a hand-computed distance/speed table at the default speed", () => {
    const result = estimateEta(koramangala, indiranagar);
    // haversine ~5.07km; default 20km/h -> ~15.2min
    expect(result.distanceMeters).toBeGreaterThan(5000);
    expect(result.distanceMeters).toBeLessThan(5200);
    expect(result.etaMinutes).toBeGreaterThanOrEqual(14);
    expect(result.etaMinutes).toBeLessThanOrEqual(16);
  });

  it("roughly halves the ETA when the average speed doubles", () => {
    const slow = estimateEta(koramangala, indiranagar, 20);
    const fast = estimateEta(koramangala, indiranagar, 40);
    expect(fast.etaMinutes).toBeLessThan(slow.etaMinutes);
    expect(Math.abs(fast.etaMinutes - slow.etaMinutes / 2)).toBeLessThanOrEqual(1);
  });

  it("returns zero distance and zero ETA for the same point", () => {
    const result = estimateEta(koramangala, koramangala);
    expect(result.distanceMeters).toBe(0);
    expect(result.etaMinutes).toBe(0);
  });

  it("never divides by zero — a non-positive speed falls back to a floor speed instead of Infinity/NaN", () => {
    const result = estimateEta(koramangala, indiranagar, 0);
    expect(Number.isFinite(result.etaMinutes)).toBe(true);
    expect(result.etaMinutes).toBeGreaterThan(0);

    const negative = estimateEta(koramangala, indiranagar, -5);
    expect(Number.isFinite(negative.etaMinutes)).toBe(true);
    expect(negative.etaMinutes).toBeGreaterThan(0);
  });

  it("never returns a negative ETA or NaN for any finite input", () => {
    const result = estimateEta({ lat: 0, lng: 0 }, { lat: 0.0001, lng: 0.0001 }, 200);
    expect(result.etaMinutes).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(result.etaMinutes)).toBe(false);
  });
});
