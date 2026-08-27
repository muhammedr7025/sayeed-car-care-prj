"use client";

/**
 * Razorpay Checkout widget adapter (PAY-3). Loads the SDK script lazily (no
 * live key needed to unit test — `CheckoutButton` takes this behind a
 * `CheckoutLauncher` interface and tests inject a mock). Final confirmation
 * of the booking still comes from the webhook (PAY-2); this only reports the
 * browser-side checkout outcome.
 */

const RAZORPAY_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const LOAD_ERROR_MESSAGE = "Could not load the payment widget. Please try again.";

export interface RazorpayCheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  keyId: string;
  orderId: string;
  amountPaise: number;
  name: string;
  description?: string;
  prefillContact?: string;
  onSuccess: (response: RazorpayCheckoutSuccess) => void;
  onDismiss: () => void;
}

export interface CheckoutLauncher {
  open(options: RazorpayCheckoutOptions): Promise<void>;
}

interface RazorpayInstance {
  open(): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

/** No module-level cached promise — re-checks the DOM each call, so a script
 *  that already failed to load doesn't wedge every later attempt. */
function loadRazorpayScript(): Promise<void> {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve();

  const existing = document.head.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_SRC}"]`);
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error(LOAD_ERROR_MESSAGE)), { once: true });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(LOAD_ERROR_MESSAGE));
    document.head.appendChild(script);
  });
}

export const razorpayCheckoutLauncher: CheckoutLauncher = {
  async open(options) {
    await loadRazorpayScript();
    if (!window.Razorpay) {
      throw new Error(LOAD_ERROR_MESSAGE);
    }
    const instance = new window.Razorpay({
      key: options.keyId,
      order_id: options.orderId,
      amount: options.amountPaise,
      currency: "INR",
      name: options.name,
      ...(options.description ? { description: options.description } : {}),
      ...(options.prefillContact ? { prefill: { contact: options.prefillContact } } : {}),
      handler: (response: RazorpayCheckoutSuccess) => options.onSuccess(response),
      modal: { ondismiss: () => options.onDismiss() },
    });
    instance.open();
  },
};
