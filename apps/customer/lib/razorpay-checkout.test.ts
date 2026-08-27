import { describe, it, expect, vi, beforeEach } from "vitest";
import { razorpayCheckoutLauncher } from "./razorpay-checkout";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

beforeEach(() => {
  delete window.Razorpay;
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

describe("razorpayCheckoutLauncher", () => {
  it("constructs Razorpay with the right options and opens it when already loaded", async () => {
    const open = vi.fn();
    const RazorpayCtor = vi.fn().mockImplementation(() => ({ open }));
    window.Razorpay = RazorpayCtor as unknown as Window["Razorpay"];

    const onSuccess = vi.fn();
    const onDismiss = vi.fn();
    await razorpayCheckoutLauncher.open({
      keyId: "rzp_test_key",
      orderId: "order_1",
      amountPaise: 380_000,
      name: "Sayyed Car Care",
      onSuccess,
      onDismiss,
    });

    expect(RazorpayCtor).toHaveBeenCalledWith(
      expect.objectContaining({ key: "rzp_test_key", order_id: "order_1", amount: 380_000 })
    );
    expect(open).toHaveBeenCalled();

    // The handler/ondismiss passed to the SDK forward to our callbacks.
    const optionsArg = RazorpayCtor.mock.calls[0]?.[0] as {
      handler: (r: unknown) => void;
      modal: { ondismiss: () => void };
    };
    optionsArg.handler({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_1", razorpay_signature: "sig" });
    expect(onSuccess).toHaveBeenCalledWith({
      razorpay_payment_id: "pay_1",
      razorpay_order_id: "order_1",
      razorpay_signature: "sig",
    });
    optionsArg.modal.ondismiss();
    expect(onDismiss).toHaveBeenCalled();
  });

  it("injects the checkout script when Razorpay isn't loaded yet, then opens once it loads", async () => {
    const open = vi.fn();
    const RazorpayCtor = vi.fn().mockImplementation(() => ({ open }));

    const openPromise = razorpayCheckoutLauncher.open({
      keyId: "rzp_test_key",
      orderId: "order_1",
      amountPaise: 380_000,
      name: "Sayyed Car Care",
      onSuccess: vi.fn(),
      onDismiss: vi.fn(),
    });

    const script = document.head.querySelector("script[src*='checkout.razorpay.com']");
    expect(script).not.toBeNull();

    window.Razorpay = RazorpayCtor as unknown as Window["Razorpay"];
    script?.dispatchEvent(new Event("load"));

    await openPromise;
    expect(open).toHaveBeenCalled();
  });

  it("rejects with a clear message if the script fails to load", async () => {
    const openPromise = razorpayCheckoutLauncher.open({
      keyId: "rzp_test_key",
      orderId: "order_1",
      amountPaise: 380_000,
      name: "Sayyed Car Care",
      onSuccess: vi.fn(),
      onDismiss: vi.fn(),
    });

    const script = document.head.querySelector("script[src*='checkout.razorpay.com']");
    script?.dispatchEvent(new Event("error"));

    await expect(openPromise).rejects.toThrow(/payment widget/i);
  });
});
