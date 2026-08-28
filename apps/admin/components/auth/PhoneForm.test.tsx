import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PhoneForm } from "./PhoneForm";
import { expectNoA11yViolations } from "../../test/axe";

const typePhone = (value: string) =>
  fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value } });
const sendButton = () => screen.getByRole("button", { name: /send code/i });

describe("PhoneForm", () => {
  it("shows an error and disables submit for an invalid number", () => {
    render(<PhoneForm onSubmit={vi.fn()} />);
    typePhone("12345");
    expect(screen.getByRole("alert")).toHaveTextContent(/10-digit/i);
    expect(sendButton()).toBeDisabled();
  });

  it("strips non-digits and caps at 10 digits", () => {
    render(<PhoneForm onSubmit={vi.fn()} />);
    typePhone("98-861 000009999");
    expect(screen.getByLabelText(/mobile number/i)).toHaveValue("9886100000");
  });

  it("submits the number in E.164 form", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PhoneForm onSubmit={onSubmit} />);
    typePhone("9886100000");
    fireEvent.click(sendButton());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("+919886100000"));
  });

  it("shows a loading label and disables the button while submitting", async () => {
    let resolve!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    render(<PhoneForm onSubmit={onSubmit} />);
    typePhone("9886100000");
    fireEvent.click(sendButton());
    expect(await screen.findByRole("button", { name: /sending/i })).toBeDisabled();
    resolve();
  });

  it("surfaces a rejection as an alert and re-enables the button", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("Too many requests"));
    render(<PhoneForm onSubmit={onSubmit} />);
    typePhone("9886100000");
    fireEvent.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many requests/i);
    expect(sendButton()).toBeEnabled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<PhoneForm onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
