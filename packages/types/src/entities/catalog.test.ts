import { describe, it, expect } from "vitest";
import { ServiceCatalogItemSchema, AddOnSchema, PriceRuleSchema } from "./catalog";

describe("ServiceCatalogItemSchema", () => {
  const valid = {
    id: "svc_1",
    name: "Full Detailing",
    tier: "FULL_DETAILING",
    durationMinutes: 180,
    basePriceBySegment: { HATCHBACK: 250000, SEDAN: 300000, SUV: 380000, LUXURY: 500000 },
    createdAt: "2026-08-01T10:00:00+05:30",
  };

  it("accepts a full segment price matrix and defaults active=true", () => {
    expect(ServiceCatalogItemSchema.parse(valid).active).toBe(true);
  });

  it("rejects a price matrix missing a segment", () => {
    const { LUXURY: _omit, ...partial } = valid.basePriceBySegment;
    expect(() =>
      ServiceCatalogItemSchema.parse({ ...valid, basePriceBySegment: partial })
    ).toThrow();
  });

  it("rejects a fractional (non-paise-integer) price", () => {
    expect(() =>
      ServiceCatalogItemSchema.parse({
        ...valid,
        basePriceBySegment: { ...valid.basePriceBySegment, SEDAN: 3000.5 },
      })
    ).toThrow();
  });

  it("rejects a non-positive duration", () => {
    expect(() => ServiceCatalogItemSchema.parse({ ...valid, durationMinutes: 0 })).toThrow();
  });
});

describe("AddOnSchema", () => {
  it("rejects a negative price", () => {
    expect(() =>
      AddOnSchema.parse({
        id: "ao_1",
        name: "Engine bay clean",
        pricePaise: -100,
        createdAt: "2026-08-01T10:00:00+05:30",
      })
    ).toThrow();
  });
});

describe("PriceRuleSchema", () => {
  it("discriminates a ZONE_SURCHARGE", () => {
    const r = PriceRuleSchema.parse({
      kind: "ZONE_SURCHARGE",
      id: "pr_1",
      zoneId: "z_1",
      amountPaise: 15000,
    });
    expect(r.kind).toBe("ZONE_SURCHARGE");
  });

  it("rejects an unknown rule kind", () => {
    expect(() => PriceRuleSchema.parse({ kind: "MYSTERY", id: "pr_2" })).toThrow();
  });

  it.todo("PROMO rejects when neither percentOff nor amountOffPaise is provided");
});
