import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ServiceDetail } from "./ServiceDetail";
import type { CatalogItemView } from "./catalog-view";
import { expectNoA11yViolations } from "../../test/axe";

const view = (over: Partial<CatalogItemView> = {}): CatalogItemView => ({
  id: "svc_1",
  name: "Ceramic Coating",
  tier: "CERAMIC_COATING",
  description: "A 9H ceramic layer with a 3-year warranty.",
  durationMinutes: 300,
  inclusions: ["Paint decontamination", "Machine polish", "Ceramic application"],
  samplePhotoStorageKeys: ["catalog/ceramic-1.jpg", "catalog/ceramic-2.jpg"],
  basePriceBySegment: { HATCHBACK: 1_800_000, SEDAN: 2_000_000, SUV: 2_400_000, LUXURY: 3_000_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  priceForSegment: 2_400_000,
  ...over,
});

describe("ServiceDetail", () => {
  it("shows the name, tier badge, duration, price and description", () => {
    render(<ServiceDetail service={view()} />);
    expect(screen.getByRole("heading", { level: 2, name: "Ceramic Coating" })).toBeInTheDocument();
    expect(screen.getByText("Ceramic Coating", { selector: "span.scc-badge" })).toBeInTheDocument();
    expect(screen.getByText(/5 hr/)).toHaveTextContent(/₹\s?24,000/);
    expect(screen.getByText(/9H ceramic layer/)).toBeInTheDocument();
  });

  it("lists the inclusions", () => {
    render(<ServiceDetail service={view()} />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(
      expect.arrayContaining(["Paint decontamination", "Machine polish", "Ceramic application"])
    );
  });

  it("renders sample photos with descriptive alt text", () => {
    render(<ServiceDetail service={view()} />);
    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(2);
    images.forEach((img) => expect(img).toHaveAttribute("alt", "Ceramic Coating sample"));
  });

  it("calls onBook, and omits the button when no handler is given", () => {
    const onBook = vi.fn();
    const { rerender } = render(<ServiceDetail service={view()} onBook={onBook} />);
    fireEvent.click(screen.getByRole("button", { name: /book this service/i }));
    expect(onBook).toHaveBeenCalledTimes(1);
    rerender(<ServiceDetail service={view()} />);
    expect(screen.queryByRole("button", { name: /book this service/i })).toBeNull();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ServiceDetail service={view()} onBook={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
