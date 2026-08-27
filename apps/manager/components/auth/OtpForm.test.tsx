import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OtpForm } from "./OtpForm";
import { expectNoA11yViolations } from "../../test/axe";

const typeCode = (value: string) =>
  fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value } });
const verifyButton = () => screen.getByRole("button", { name: /^verify$/i });

describe("OtpForm", () => {
  it("shows only the last 4 digits of the phone", () => {
    render(<OtpForm phone="+919886124821" onSubmit={vi.fn()} />);
    expect(screen.getByText(/•••• •• 4821/)).toBeInTheDocument();
  });

  it("disables submit until exactly 6 digits are entered", () => {
    render(<OtpForm phone="+919886124821" onSubmit={vi.fn()} />);
    typeCode("1234");
    expect(screen.getByRole("alert")).toHaveTextContent(/6-digit/i);
    expect(verifyButton()).toBeDisabled();
    typeCode("123456");
    expect(verifyButton()).toBeEnabled();
  });

  it("submits the entered code", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<OtpForm phone="+919886124821" onSubmit={onSubmit} />);
    typeCode("123456");
    fireEvent.click(verifyButton());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("123456"));
  });

  it("surfaces a rejection as an alert", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("INVALID_CODE: incorrect code"));
    render(<OtpForm phone="+919886124821" onSubmit={onSubmit} />);
    typeCode("000000");
    fireEvent.click(verifyButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/incorrect code/i);
  });

  it("calls onResend when the resend button is used", () => {
    const onResend = vi.fn().mockResolvedValue(undefined);
    render(<OtpForm phone="+919886124821" onSubmit={vi.fn()} onResend={onResend} />);
    fireEvent.click(screen.getByRole("button", { name: /resend code/i }));
    expect(onResend).toHaveBeenCalledTimes(1);
  });

  it("omits the resend button when no handler is given", () => {
    render(<OtpForm phone="+919886124821" onSubmit={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /resend code/i })).toBeNull();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<OtpForm phone="+919886124821" onSubmit={vi.fn()} onResend={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
