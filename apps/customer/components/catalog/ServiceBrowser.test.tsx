import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ServiceBrowser } from "./ServiceBrowser";
import type { CatalogItemView } from "./catalog-view";
import { expectNoA11yViolations } from "../../test/axe";

const view = (over: Partial<CatalogItemView> = {}): CatalogItemView => ({
  id: "svc_1",
  name: "Signature Detail",
  tier: "FULL_DETAILING",
  description: "A full interior + exterior detail.",
  durationMinutes: 210,
  inclusions: ["Foam wash", "Interior vacuum"],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  priceForSegment: 380_000,
  ...over,
});

const other = view({ id: "svc_2", name: "Express Wash", tier: "EXPRESS_WASH", priceForSegment: 60_000 });

describe("ServiceBrowser", () => {
  it("lists every service it is given", () => {
    render(
      <ServiceBrowser
        services={[view(), other]}
        tier="ALL"
        onTierChange={vi.fn()}
        selectedId={null}
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByRole("heading", { name: "Signature Detail" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Express Wash" })).toBeInTheDocument();
  });

  it("shows an empty state when the tier has no services", () => {
    render(
      <ServiceBrowser services={[]} tier="CERAMIC_COATING" onTierChange={vi.fn()} selectedId={null} onSelect={vi.fn()} />
    );
    expect(screen.getByText(/no services available/i)).toBeInTheDocument();
  });

  it("calls onTierChange when a different category is chosen", () => {
    const onTierChange = vi.fn();
    render(
      <ServiceBrowser services={[view()]} tier="ALL" onTierChange={onTierChange} selectedId={null} onSelect={vi.fn()} />
    );
    fireEvent.change(screen.getByLabelText(/filter by category/i), { target: { value: "EXPRESS_WASH" } });
    expect(onTierChange).toHaveBeenCalledWith("EXPRESS_WASH");
  });

  it("shows the detail panel for the selected service only", () => {
    const { rerender } = render(
      <ServiceBrowser services={[view(), other]} tier="ALL" onTierChange={vi.fn()} selectedId={null} onSelect={vi.fn()} />
    );
    expect(screen.queryByText("Foam wash")).not.toBeInTheDocument();

    rerender(
      <ServiceBrowser
        services={[view(), other]}
        tier="ALL"
        onTierChange={vi.fn()}
        selectedId="svc_1"
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByText("Foam wash")).toBeInTheDocument();
  });

  it("wires the detail panel's Book button to onBook with the selected id", () => {
    const onBook = vi.fn();
    render(
      <ServiceBrowser
        services={[view()]}
        tier="ALL"
        onTierChange={vi.fn()}
        selectedId="svc_1"
        onSelect={vi.fn()}
        onBook={onBook}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /book this service/i }));
    expect(onBook).toHaveBeenCalledWith("svc_1");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <ServiceBrowser services={[view(), other]} tier="ALL" onTierChange={vi.fn()} selectedId="svc_1" onSelect={vi.fn()} />
    );
    await expectNoA11yViolations(container);
  });
});
