import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { PricingBreakdown } from "@sayyed/pricing-engine";
import { PriceBreakdown } from "./PriceBreakdown";
import { expectNoA11yViolations } from "../../test/axe";

const breakdown = (over: Partial<PricingBreakdown> = {}): PricingBreakdown => ({
  base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
  addOns: [{ code: "ADDON:ao_engine", label: "Engine bay clean", amountPaise: 40_000 }],
  surcharges: [{ code: "PEAK_SLOT", label: "Peak-slot surcharge", amountPaise: 20_000 }],
  discounts: [{ code: "PROMO", label: "Promo discount", amountPaise: -44_000 }],
  totalPaise: 396_000,
  traceId: "pt_abc123",
  ...over,
});

const rowAmount = (label: RegExp) =>
  within(screen.getByRole("row", { name: (name) => label.test(name) }))
    .getAllByRole("cell")[0]?.textContent ?? "";

describe("PriceBreakdown", () => {
  it("renders base, add-on, surcharge and discount lines with formatted amounts", () => {
    render(<PriceBreakdown breakdown={breakdown()} />);
    expect(rowAmount(/Full Detailing/)).toMatch(/₹\s?3,800/);
    expect(rowAmount(/Engine bay clean/)).toMatch(/₹\s?400/);
    expect(rowAmount(/Peak-slot surcharge/)).toMatch(/₹\s?200/);
  });

  it("shows a discount line as a negative amount", () => {
    render(<PriceBreakdown breakdown={breakdown()} />);
    expect(rowAmount(/Promo discount/)).toMatch(/-.*440/);
  });

  it("renders the engine's total verbatim — it does NOT recompute from the visible lines", () => {
    // lines sum to 396,000 but the engine says 100,000 — the component must trust the engine.
    render(<PriceBreakdown breakdown={breakdown({ totalPaise: 100_000 })} />);
    expect(rowAmount(/^Total\b/)).toMatch(/₹\s?1,000\b/);
    expect(rowAmount(/^Total\b/)).not.toMatch(/3,960/);
  });

  it("exposes the pricing traceId for support / audit (PRD §12)", () => {
    const { container } = render(<PriceBreakdown breakdown={breakdown()} />);
    expect(container.querySelector("table")).toHaveAttribute("data-trace-id", "pt_abc123");
  });

  it("handles a bare breakdown (base + total only)", () => {
    render(
      <PriceBreakdown
        breakdown={breakdown({ addOns: [], surcharges: [], discounts: [], totalPaise: 380_000 })}
      />
    );
    expect(screen.getAllByRole("row")).toHaveLength(2); // base + total
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<PriceBreakdown breakdown={breakdown()} />);
    await expectNoA11yViolations(container);
  });
});
