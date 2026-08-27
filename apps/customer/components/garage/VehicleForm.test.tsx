import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { VehicleForm } from "./VehicleForm";
import { expectNoA11yViolations } from "../../test/axe";

const field = (name: RegExp) => screen.getByLabelText(name);
const addButton = () => screen.getByRole("button", { name: /add vehicle/i });
const fillRequired = () => {
  fireEvent.change(field(/^make$/i), { target: { value: "BMW" } });
  fireEvent.change(field(/^model$/i), { target: { value: "X5" } });
};

describe("VehicleForm", () => {
  it("keeps submit disabled until make and model are filled", () => {
    render(<VehicleForm onSubmit={vi.fn()} />);
    expect(addButton()).toBeDisabled();
    fillRequired();
    expect(addButton()).toBeEnabled();
  });

  it("flags an out-of-range year and blocks submit", () => {
    render(<VehicleForm onSubmit={vi.fn()} />);
    fillRequired();
    fireEvent.change(field(/year/i), { target: { value: "1200" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/1980 and 2100/);
    expect(addButton()).toBeDisabled();
  });

  it("upper-cases the number plate as it is typed", () => {
    render(<VehicleForm onSubmit={vi.fn()} />);
    fireEvent.change(field(/number plate/i), { target: { value: "ka01ab1234" } });
    expect(field(/number plate/i)).toHaveValue("KA01AB1234");
  });

  it("submits trimmed values, year as a number, empty optionals as undefined", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<VehicleForm onSubmit={onSubmit} />);
    fireEvent.change(field(/segment/i), { target: { value: "LUXURY" } });
    fireEvent.change(field(/^make$/i), { target: { value: "  BMW " } });
    fireEvent.change(field(/^model$/i), { target: { value: " X5 " } });
    fireEvent.change(field(/year/i), { target: { value: "2024" } });
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        segment: "LUXURY",
        make: "BMW",
        model: "X5",
        variant: undefined,
        year: 2024,
        plate: undefined,
        fuelType: undefined,
        photoStorageKeys: [],
      })
    );
  });

  it("resets the fields after a successful add", async () => {
    render(<VehicleForm onSubmit={vi.fn().mockResolvedValue(undefined)} />);
    fillRequired();
    fireEvent.click(addButton());
    await waitFor(() => expect(field(/^make$/i)).toHaveValue(""));
  });

  it("surfaces a rejection as an alert and keeps the entered values", async () => {
    render(
      <VehicleForm onSubmit={vi.fn().mockRejectedValue(new Error("That number plate is already in your garage"))} />
    );
    fillRequired();
    fireEvent.click(addButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/already in your garage/i);
    expect(field(/^make$/i)).toHaveValue("BMW");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<VehicleForm onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });

  it("offers a searchable make/model catalog via <datalist> that stays free text", () => {
    const { container } = render(<VehicleForm onSubmit={vi.fn()} />);

    expect(field(/^make$/i)).toHaveAttribute("list", "v-make-options");
    const makeOptions = [...container.querySelectorAll("#v-make-options option")].map(
      (o) => (o as HTMLOptionElement).value
    );
    expect(makeOptions).toContain("BMW");

    // narrows the model suggestions once a recognised make is typed
    fireEvent.change(field(/^make$/i), { target: { value: "BMW" } });
    const modelOptions = [...container.querySelectorAll("#v-model-options option")].map(
      (o) => (o as HTMLOptionElement).value
    );
    expect(modelOptions).toEqual(expect.arrayContaining(["3 Series", "X5"]));
    expect(modelOptions).not.toContain("Swift");

    // an uncommon make/model is still accepted — the list is suggestions only
    fireEvent.change(field(/^make$/i), { target: { value: "Some Uncommon Brand" } });
    fireEvent.change(field(/^model$/i), { target: { value: "One-Off Model" } });
    expect(field(/^model$/i)).toHaveValue("One-Off Model");
  });
});
