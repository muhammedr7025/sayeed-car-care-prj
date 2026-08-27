import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CheckoutButton } from "./CheckoutButton";
import type { CheckoutLauncher, RazorpayCheckoutOptions } from "../../lib/razorpay-checkout";
import { expectNoA11yViolations } from "../../test/axe";

function makeLauncher(over: Partial<CheckoutLauncher> = {}): CheckoutLauncher {
  return {
    open: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

const renderButton = (launcher: CheckoutLauncher, onPaid = vi.fn()) =>
  render(
    <CheckoutButton launcher={launcher} keyId="rzp_test_key" orderId="order_1" amountPaise={380_000} onPaid={onPaid} />
  );

describe("CheckoutButton", () => {
  it("shows the amount to pay", () => {
    renderButton(makeLauncher());
    expect(screen.getByRole("button", { name: /pay ₹\s?3,800/i })).toBeInTheDocument();
  });

  it("opens the launcher with the order details on click", async () => {
    const open = vi.fn().mockResolvedValue(undefined);
    renderButton(makeLauncher({ open }));
    fireEvent.click(screen.getByRole("button", { name: /pay/i }));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        expect.objectContaining({ keyId: "rzp_test_key", orderId: "order_1", amountPaise: 380_000 })
      )
    );
  });

  it("calls onPaid with the checkout response on success", async () => {
    const success = {
      razorpay_payment_id: "pay_1",
      razorpay_order_id: "order_1",
      razorpay_signature: "sig",
    };
    const open = vi.fn().mockImplementation(async (options: RazorpayCheckoutOptions) => {
      options.onSuccess(success);
    });
    const onPaid = vi.fn();
    renderButton(makeLauncher({ open }), onPaid);
    fireEvent.click(screen.getByRole("button", { name: /pay/i }));

    await waitFor(() => expect(onPaid).toHaveBeenCalledWith(success));
  });

  it("shows a retry-friendly message when the widget is dismissed without paying", async () => {
    const open = vi.fn().mockImplementation(async (options: RazorpayCheckoutOptions) => {
      options.onDismiss();
    });
    renderButton(makeLauncher({ open }));
    fireEvent.click(screen.getByRole("button", { name: /pay/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(/not completed/i);
    expect(screen.getByRole("button", { name: /pay/i })).toBeEnabled();
  });

  it("surfaces a launcher failure (e.g. the script couldn't load) as an alert", async () => {
    const open = vi.fn().mockRejectedValue(new Error("Could not load the payment widget."));
    renderButton(makeLauncher({ open }));
    fireEvent.click(screen.getByRole("button", { name: /pay/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load the payment widget/i);
    expect(screen.getByRole("button", { name: /pay/i })).toBeEnabled();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderButton(makeLauncher());
    await expectNoA11yViolations(container);
  });
});
