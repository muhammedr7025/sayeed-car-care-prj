import { describe, it, expect } from "vitest";
import { VEHICLE_MAKES, modelsForMake } from "./vehicle-catalog";

describe("vehicle-catalog", () => {
  it("exposes a non-empty list of makes with underscores turned into spaces", () => {
    expect(VEHICLE_MAKES.length).toBeGreaterThan(5);
    expect(VEHICLE_MAKES).toContain("Maruti Suzuki");
    expect(VEHICLE_MAKES.some((m) => m.includes("_"))).toBe(false);
  });

  it("returns the models for a recognised make", () => {
    expect(modelsForMake("BMW")).toContain("3 Series");
  });

  it("resolves a make with a space back to its underscored catalog key", () => {
    expect(modelsForMake("Maruti Suzuki")).toContain("Swift");
  });

  it("is tolerant of surrounding whitespace", () => {
    expect(modelsForMake("  BMW  ")).toContain("X5");
  });

  it("falls back to every model when the make isn't recognised", () => {
    const all = modelsForMake("Some Unknown Make");
    expect(all).toContain("Swift");
    expect(all).toContain("3 Series");
    expect(all.length).toBeGreaterThan(20);
  });
});
