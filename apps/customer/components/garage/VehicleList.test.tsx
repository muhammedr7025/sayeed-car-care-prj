import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { Vehicle } from "@sayyed/types";
import { VehicleList } from "./VehicleList";
import { expectNoA11yViolations } from "../../test/axe";

const vehicle = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: "v1",
  ownerId: "u1",
  segment: "LUXURY",
  make: "BMW",
  model: "X5",
  photoStorageKeys: [],
  createdAt: "2026-08-01T00:00:00Z",
  ...over,
});

describe("VehicleList", () => {
  it("shows an empty-state message with no vehicles", () => {
    render(<VehicleList vehicles={[]} onRemove={vi.fn()} />);
    expect(screen.getByText(/garage is empty/i)).toBeInTheDocument();
  });

  it("renders one row per vehicle with make, model, segment and plate", () => {
    render(
      <VehicleList
        vehicles={[vehicle({ id: "v1", plate: "KA01AB1234" }), vehicle({ id: "v2", make: "Audi", model: "Q7", plate: undefined })]}
        onRemove={vi.fn()}
      />
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const bmwRow = screen.getByText(/BMW X5/).closest("p");
    expect(bmwRow).toHaveTextContent(/LUXURY/);
    expect(bmwRow).toHaveTextContent(/KA01AB1234/);
    // no plate → no trailing separator
    expect(screen.getByText(/Audi Q7/).closest("p")?.textContent).toMatch(/Audi Q7 · LUXURY$/);
  });

  it("removes only after a confirm step", async () => {
    const onRemove = vi.fn().mockResolvedValue(undefined);
    render(<VehicleList vehicles={[vehicle()]} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /confirm remove/i }));
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith("v1"));
  });

  it("cancel aborts the removal", () => {
    const onRemove = vi.fn();
    render(<VehicleList vehicles={[vehicle()]} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.getByRole("button", { name: /^remove$/i })).toBeInTheDocument();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("surfaces a removal failure as an alert", async () => {
    const onRemove = vi.fn().mockRejectedValue(new Error("network down"));
    render(<VehicleList vehicles={[vehicle()]} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm remove/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/network down/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <VehicleList vehicles={[vehicle({ plate: "KA01AB1234" })]} onRemove={vi.fn()} />
    );
    await expectNoA11yViolations(container);
  });
});
