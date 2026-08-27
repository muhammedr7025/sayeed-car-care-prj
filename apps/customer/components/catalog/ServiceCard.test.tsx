import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ServiceCard } from "./ServiceCard";
import type { CatalogItemView } from "./catalog-view";
import { expectNoA11yViolations } from "../../test/axe";

const view = (over: Partial<CatalogItemView> = {}): CatalogItemView => ({
  id: "svc_1",
  name: "Signature Detail",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 210,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  priceForSegment: 380_000,
  ...over,
});

describe("ServiceCard", () => {
  it("shows the tier badge, name, duration and segment price", () => {
    render(<ServiceCard service={view()} />);
    expect(screen.getByText("Full Detailing")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Signature Detail" })).toBeInTheDocument();
    expect(screen.getByText(/3 hr 30 min/)).toHaveTextContent(/₹\s?3,800/);
  });

  it('falls back to "from ₹<lowest>" when the segment price is unknown', () => {
    render(<ServiceCard service={view({ priceForSegment: null })} />);
    expect(screen.getByText(/from ₹\s?2,500/)).toBeInTheDocument();
  });

  it("calls onSelect with the id and reflects the selected state", () => {
    const onSelect = vi.fn();
    const { rerender } = render(<ServiceCard service={view()} onSelect={onSelect} />);
    const button = screen.getByRole("button", { name: /^select$/i });
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(onSelect).toHaveBeenCalledWith("svc_1");
    rerender(<ServiceCard service={view()} onSelect={onSelect} selected />);
    expect(screen.getByRole("button", { name: /selected/i })).toHaveAttribute("aria-pressed", "true");
  });

  it("renders static (no button) when onSelect is omitted", () => {
    render(<ServiceCard service={view()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ServiceCard service={view()} onSelect={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
