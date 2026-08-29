import { describe, it, expect } from "vitest";
import { DEFAULT_SCHEDULING, resolveSchedulingConfig } from "./scheduling-config";

describe("resolveSchedulingConfig (CITY-1)", () => {
  it("returns the platform default when a zone has no override", () => {
    expect(resolveSchedulingConfig(null)).toEqual(DEFAULT_SCHEDULING);
    expect(resolveSchedulingConfig(undefined)).toEqual(DEFAULT_SCHEDULING);
  });

  it("merges a partial override field-by-field, keeping every other default", () => {
    const resolved = resolveSchedulingConfig({ utcOffsetMinutes: 210 });
    expect(resolved.utcOffsetMinutes).toBe(210);
    expect(resolved.dayStart).toBe(DEFAULT_SCHEDULING.dayStart);
    expect(resolved.dayEnd).toBe(DEFAULT_SCHEDULING.dayEnd);
    expect(resolved.peakWindows).toEqual(DEFAULT_SCHEDULING.peakWindows);
  });

  it("lets a zone override its own peak windows independently of the offset", () => {
    const resolved = resolveSchedulingConfig({ peakWindows: [{ from: "12:00", to: "14:00" }] });
    expect(resolved.peakWindows).toEqual([{ from: "12:00", to: "14:00" }]);
    expect(resolved.utcOffsetMinutes).toBe(DEFAULT_SCHEDULING.utcOffsetMinutes);
  });

  it("ignores unrecognized keys on a malformed override rather than throwing", () => {
    const resolved = resolveSchedulingConfig({ utcOffsetMinutes: 60, notARealField: "x" } as never);
    expect(resolved.utcOffsetMinutes).toBe(60);
    expect(resolved).not.toHaveProperty("notARealField");
  });
});
