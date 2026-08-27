import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { AddOn } from "@sayyed/types";
import { AddOnPicker } from "./AddOnPicker";
import { expectNoA11yViolations } from "../../test/axe";

const addOn = (over: Partial<AddOn> = {}): AddOn => ({
  id: "ao_1",
  name: "Engine bay clean",
  description: "",
  pricePaise: 40_000,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  ...over,
});

const engineBay = addOn({ id: "ao_engine", name: "Engine bay clean", pricePaise: 40_000 });
const petHair = addOn({ id: "ao_pet", name: "Pet-hair removal", pricePaise: 30_000 });

describe("AddOnPicker", () => {
  it("shows an empty-state message with no add-ons", () => {
    render(<AddOnPicker addOns={[]} selectedIds={[]} onChange={vi.fn()} />);
    expect(screen.getByText(/no add-ons available/i)).toBeInTheDocument();
  });

  it("renders a checkbox per add-on with name and price", () => {
    render(<AddOnPicker addOns={[engineBay, petHair]} selectedIds={[]} onChange={vi.fn()} />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByText(/Engine bay clean — ₹\s?400/)).toBeInTheDocument();
  });

  it("reflects the selectedIds prop", () => {
    render(<AddOnPicker addOns={[engineBay, petHair]} selectedIds={["ao_pet"]} onChange={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: /pet-hair/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /engine bay/i })).not.toBeChecked();
  });

  it("adds an id on check and removes it on uncheck", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <AddOnPicker addOns={[engineBay, petHair]} selectedIds={[]} onChange={onChange} />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /engine bay/i }));
    expect(onChange).toHaveBeenLastCalledWith(["ao_engine"]);

    rerender(<AddOnPicker addOns={[engineBay, petHair]} selectedIds={["ao_engine"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /engine bay/i }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <AddOnPicker
        addOns={[engineBay, addOn({ id: "ao_odour", name: "Odour treatment", description: "Ozone", pricePaise: 25_000 })]}
        selectedIds={["ao_engine"]}
        onChange={vi.fn()}
      />
    );
    await expectNoA11yViolations(container);
  });
});
