import { describe, it, expect } from "vitest";
import { calculatePrice, PricingError, type PricingRequest } from "./pricing-engine";

/**
 * Non-negotiable #3 — the Pricing Engine is the single source of price truth and
 * these tests are the acceptance criteria (PRD §8.3, §11.1). Formula (PRD §8.3):
 *
 *   total = base(segment) + Σ add-ons + Σ surcharges − Σ discounts   (clamped ≥ 0)
 *
 * Percentage discounts are computed against the pre-discount total (base +
 * add-ons + surcharges) regardless of their position in the discount list.
 */

const service = {
  id: "svc_full_detail",
  name: "Full Detailing",
  basePriceBySegment: {
    HATCHBACK: 250_000,
    SEDAN: 300_000,
    SUV: 380_000,
    LUXURY: 500_000,
  },
} as const;

const engineBay = { id: "ao_engine_bay", name: "Engine bay clean", pricePaise: 40_000 };
const petHair = { id: "ao_pet_hair", name: "Pet-hair removal", pricePaise: 30_000 };

const req = (over: Partial<PricingRequest> = {}): PricingRequest => ({
  service: { ...service },
  segment: "SEDAN",
  ...over,
});

const sumLines = (b: ReturnType<typeof calculatePrice>) =>
  b.base.amountPaise +
  b.addOns.reduce((n, l) => n + l.amountPaise, 0) +
  b.surcharges.reduce((n, l) => n + l.amountPaise, 0) +
  b.discounts.reduce((n, l) => n + l.amountPaise, 0);

describe("calculatePrice — base & segment", () => {
  it("resolves the base price for the requested segment", () => {
    const b = calculatePrice(req({ segment: "SUV" }));
    expect(b.base.code).toBe("BASE");
    expect(b.base.amountPaise).toBe(380_000);
    expect(b.base.label).toContain("SUV");
    expect(b.totalPaise).toBe(380_000);
  });

  it("throws PricingError when the segment has no base price", () => {
    const broken = req({
      service: { ...service, basePriceBySegment: { ...service.basePriceBySegment, SUV: undefined as unknown as number } },
      segment: "SUV",
    });
    expect(() => calculatePrice(broken)).toThrow(PricingError);
  });

  it("throws PricingError on a negative or fractional base price", () => {
    expect(() =>
      calculatePrice(req({ service: { ...service, basePriceBySegment: { ...service.basePriceBySegment, SEDAN: -1 } } }))
    ).toThrow(PricingError);
    expect(() =>
      calculatePrice(req({ service: { ...service, basePriceBySegment: { ...service.basePriceBySegment, SEDAN: 300_000.5 } } }))
    ).toThrow(PricingError);
  });
});

describe("calculatePrice — add-ons", () => {
  it("adds each add-on as its own itemised line and sums them into the total", () => {
    const b = calculatePrice(req({ segment: "SUV", addOns: [engineBay, petHair] }));
    expect(b.addOns).toHaveLength(2);
    expect(b.addOns[0]).toMatchObject({ label: "Engine bay clean", amountPaise: 40_000 });
    expect(b.addOns[1]).toMatchObject({ label: "Pet-hair removal", amountPaise: 30_000 });
    expect(b.totalPaise).toBe(380_000 + 40_000 + 30_000);
  });

  it("rejects a negative add-on price", () => {
    expect(() =>
      calculatePrice(req({ addOns: [{ id: "ao_x", name: "Bad", pricePaise: -100 }] }))
    ).toThrow(PricingError);
  });
});

describe("calculatePrice — surcharges", () => {
  it("itemises the out-of-zone and peak-slot surcharges separately", () => {
    const b = calculatePrice(
      req({
        surcharges: [
          { code: "ZONE_OUT_OF_AREA", amountPaise: 15_000 },
          { code: "PEAK_SLOT", amountPaise: 20_000 },
        ],
      })
    );
    expect(b.surcharges.map((l) => l.code)).toEqual(["ZONE_OUT_OF_AREA", "PEAK_SLOT"]);
    expect(b.totalPaise).toBe(300_000 + 15_000 + 20_000);
  });
});

describe("calculatePrice — discounts", () => {
  it("subtracts a fixed promo amount as a negative line", () => {
    const b = calculatePrice(
      req({ discounts: [{ code: "PROMO", promoCode: "WELCOME50", amountOffPaise: 50_000 }] })
    );
    expect(b.discounts[0]).toMatchObject({ code: "PROMO", amountPaise: -50_000 });
    expect(b.totalPaise).toBe(250_000);
  });

  it("computes a percentage promo against the pre-discount total", () => {
    const b = calculatePrice(
      req({
        segment: "SUV",
        addOns: [engineBay],
        surcharges: [{ code: "PEAK_SLOT", amountPaise: 20_000 }],
        discounts: [{ code: "PROMO", promoCode: "TEN", percentOff: 10 }],
      })
    );
    // pre-discount = 380000 + 40000 + 20000 = 440000; 10% = 44000
    expect(b.discounts[0]?.amountPaise).toBe(-44_000);
    expect(b.totalPaise).toBe(396_000);
  });

  it("stacks multiple discounts in list order, each a separate line", () => {
    const b = calculatePrice(
      req({
        discounts: [
          { code: "SUBSCRIPTION", planId: "plan_monthly", percentOff: 10 },
          { code: "WALLET_CREDIT", amountPaise: 20_000 },
        ],
      })
    );
    expect(b.discounts.map((l) => [l.code, l.amountPaise])).toEqual([
      ["SUBSCRIPTION", -30_000],
      ["WALLET_CREDIT", -20_000],
    ]);
    expect(b.totalPaise).toBe(250_000);
  });

  it("computes percentage discounts on the pre-discount total regardless of list position", () => {
    const b = calculatePrice(
      req({
        discounts: [
          { code: "WALLET_CREDIT", amountPaise: 20_000 },
          { code: "PROMO", promoCode: "TEN", percentOff: 10 },
        ],
      })
    );
    // promo is still 10% of 300000 = 30000, not 10% of 280000
    expect(b.discounts.find((l) => l.code === "PROMO")?.amountPaise).toBe(-30_000);
    expect(b.totalPaise).toBe(250_000);
  });

  it("clamps the total at zero and caps the offending discount line so the breakdown still reconciles", () => {
    const b = calculatePrice(
      req({ segment: "HATCHBACK", discounts: [{ code: "WALLET_CREDIT", amountPaise: 300_000 }] })
    );
    expect(b.totalPaise).toBe(0);
    expect(b.discounts[0]?.amountPaise).toBe(-250_000);
    expect(sumLines(b)).toBe(0);
  });

  it("rejects a promo with neither percentOff nor amountOffPaise", () => {
    expect(() =>
      calculatePrice(req({ discounts: [{ code: "PROMO", promoCode: "EMPTY" }] }))
    ).toThrow(PricingError);
  });

  it("rejects a percentage outside (0, 100]", () => {
    expect(() =>
      calculatePrice(req({ discounts: [{ code: "SUBSCRIPTION", planId: "p", percentOff: 0 }] }))
    ).toThrow(PricingError);
    expect(() =>
      calculatePrice(req({ discounts: [{ code: "SUBSCRIPTION", planId: "p", percentOff: 120 }] }))
    ).toThrow(PricingError);
  });
});

describe("calculatePrice — reconciliation, determinism, traceability", () => {
  it("total always equals base + Σ add-ons + Σ surcharges + Σ discounts", () => {
    const b = calculatePrice(
      req({
        segment: "LUXURY",
        addOns: [engineBay, petHair],
        surcharges: [
          { code: "ZONE_OUT_OF_AREA", amountPaise: 15_000 },
          { code: "PEAK_SLOT", amountPaise: 20_000 },
        ],
        discounts: [
          { code: "PROMO", promoCode: "TEN", percentOff: 10 },
          { code: "WALLET_CREDIT", amountPaise: 25_000 },
        ],
      })
    );
    // pre-discount = 500000+40000+30000+15000+20000 = 605000; 10% = 60500; − 25000
    expect(b.totalPaise).toBe(519_500);
    expect(sumLines(b)).toBe(b.totalPaise);
  });

  it("is deterministic — identical requests yield an identical breakdown (traceId included)", () => {
    const input = req({ segment: "SUV", addOns: [engineBay], discounts: [{ code: "PROMO", promoCode: "TEN", percentOff: 10 }] });
    expect(calculatePrice(input)).toEqual(calculatePrice(input));
  });

  it("emits a traceId so any customer-facing price is traceable back to this call (PRD §12)", () => {
    const b = calculatePrice(req());
    expect(b.traceId).toMatch(/^pt_[0-9a-z]+$/);
    // a different request produces a different traceId
    expect(calculatePrice(req({ segment: "LUXURY" })).traceId).not.toBe(b.traceId);
  });
});
