import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ProfileForm } from "./ProfileForm";
import { expectNoA11yViolations } from "../../test/axe";

const nameField = () => screen.getByLabelText(/full name/i);
const emailField = () => screen.getByLabelText(/email/i);
const saveButton = () => screen.getByRole("button", { name: /save/i });

const initial = { fullName: "New Customer", email: null };

describe("ProfileForm", () => {
  it("starts pristine with Save disabled", () => {
    render(<ProfileForm initial={initial} onSave={vi.fn()} />);
    expect(nameField()).toHaveValue("New Customer");
    expect(saveButton()).toBeDisabled();
  });

  it("enables Save once a field differs from the initial value", () => {
    render(<ProfileForm initial={initial} onSave={vi.fn()} />);
    fireEvent.change(nameField(), { target: { value: "Aditi Rao" } });
    expect(saveButton()).toBeEnabled();
  });

  it("goes back to disabled when the value is edited back to the original", () => {
    render(<ProfileForm initial={initial} onSave={vi.fn()} />);
    fireEvent.change(nameField(), { target: { value: "Aditi" } });
    expect(saveButton()).toBeEnabled();
    fireEvent.change(nameField(), { target: { value: "New Customer" } });
    expect(saveButton()).toBeDisabled();
  });

  it("blocks an empty name and a malformed email", () => {
    render(<ProfileForm initial={initial} onSave={vi.fn()} />);
    fireEvent.change(nameField(), { target: { value: "  " } });
    expect(saveButton()).toBeDisabled();
    fireEvent.change(nameField(), { target: { value: "Aditi Rao" } });
    fireEvent.change(emailField(), { target: { value: "nope" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/valid email/i);
    expect(saveButton()).toBeDisabled();
  });

  it("sends only the changed fields, email trimmed, blank email as null", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ProfileForm initial={{ fullName: "New Customer", email: "old@example.com" }} onSave={onSave} />);
    fireEvent.change(emailField(), { target: { value: "  " } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ email: null }));
  });

  it("submits a new name and email together", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ProfileForm initial={initial} onSave={onSave} />);
    fireEvent.change(nameField(), { target: { value: " Aditi Rao " } });
    fireEvent.change(emailField(), { target: { value: " aditi@example.com " } });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ fullName: "Aditi Rao", email: "aditi@example.com" }),
    );
  });

  it("shows the server error and keeps the form dirty", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("that email is already linked to another account"));
    render(<ProfileForm initial={initial} onSave={onSave} />);
    fireEvent.change(emailField(), { target: { value: "taken@example.com" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/already linked/i));
    expect(saveButton()).toBeEnabled();
  });

  it("confirms a successful save and re-disables Save", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ProfileForm initial={initial} onSave={onSave} />);
    fireEvent.change(nameField(), { target: { value: "Aditi Rao" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/saved/i));
    expect(saveButton()).toBeDisabled();
  });

  it("has no a11y violations", async () => {
    const { container } = render(<ProfileForm initial={initial} onSave={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
