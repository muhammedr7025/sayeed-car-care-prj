"use client";

import { useState } from "react";
import { Button, formatPaiseINR } from "@sayyed/ui";
import type { CheckoutLauncher, RazorpayCheckoutSuccess } from "../../lib/razorpay-checkout";

export interface CheckoutButtonProps {
  launcher: CheckoutLauncher;
  keyId: string;
  orderId: string;
  amountPaise: number;
  businessName?: string;
  onPaid: (response: RazorpayCheckoutSuccess) => void;
}

/**
 * Razorpay checkout widget (PAY-3). Final booking confirmation still comes
 * from the webhook (PAY-2) — this only reports the browser-side checkout
 * outcome, so `onPaid` should show "payment received, confirming your
 * booking" rather than claim the booking is CONFIRMED itself.
 */
export function CheckoutButton({
  launcher,
  keyId,
  orderId,
  amountPaise,
  businessName = "Sayyed Car Care",
  onPaid,
}: CheckoutButtonProps) {
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    setDismissed(false);
    try {
      await launcher.open({
        keyId,
        orderId,
        amountPaise,
        name: businessName,
        onSuccess: (response) => {
          setBusy(false);
          onPaid(response);
        },
        onDismiss: () => {
          setBusy(false);
          setDismissed(true);
        },
      });
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Could not open the payment widget. Please try again.");
    }
  }

  return (
    <div>
      {error ? <p role="alert">{error}</p> : null}
      {dismissed ? <p role="status">Payment was not completed. You can try again.</p> : null}
      <Button type="button" onClick={handleClick} disabled={busy}>
        {busy ? "Opening payment…" : `Pay ${formatPaiseINR(amountPaise)}`}
      </Button>
    </div>
  );
}
