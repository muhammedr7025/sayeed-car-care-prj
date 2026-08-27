import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QuickAddressForm } from "./QuickAddressForm";
import { expectNoA11yViolations } from "../../test/axe";

const fill = () => {
  fireEvent.change(screen.getByLabelText(/address line/i), { target: { value: "Prestige Lakeside" } });
  fireEvent.change(screen.getByLabelText(/pincode/i), { target: { value: "560087" } });
  fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "12.95" } });
  fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: "77.75" } });
};

describe("QuickAddressForm", () => {
  it("keeps submit disabled until every field is valid", () => {
    render(<QuickAddressForm onSubmit={vi.fn()} />);
    const submit = screen.getByRole("button", { name: /save address/i });
    expect(submit).toBeDisabled();
    fill();
    expect(submit).toBeEnabled();
  });

  it("rejects a pincode shorter than 6 digits", () => {
    render(<QuickAddressForm onSubmit={vi.fn()} />);
    fill();
    fireEvent.change(screen.getByLabelText(/pincode/i), { target: { value: "5600" } });
    expect(screen.getByRole("button", { name: /save address/i })).toBeDisabled();
  });

  it("submits trimmed line, pincode, and numeric geo", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<QuickAddressForm onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/address line/i), { target: { value: "  Prestige Lakeside  " } });
    fireEvent.change(screen.getByLabelText(/pincode/i), { target: { value: "560087" } });
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "12.95" } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: "77.75" } });
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        line: "Prestige Lakeside",
        pincode: "560087",
        geo: { lat: 12.95, lng: 77.75 },
      })
    );
  });

  it("resets after a successful save", async () => {
    render(<QuickAddressForm onSubmit={vi.fn().mockResolvedValue(undefined)} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));
    await waitFor(() => expect(screen.getByLabelText(/address line/i)).toHaveValue(""));
  });

  it("surfaces a rejection as an alert and keeps the entered values", async () => {
    render(<QuickAddressForm onSubmit={vi.fn().mockRejectedValue(new Error("Could not save this address"))} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not save/i);
    expect(screen.getByLabelText(/address line/i)).toHaveValue("Prestige Lakeside");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<QuickAddressForm onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
