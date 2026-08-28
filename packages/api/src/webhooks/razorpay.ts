import { assertWebhookSignature, PaymentSignatureError, processWebhookOnce } from "@sayyed/payments";
import { assertBookingTransitionAllowed, BookingTransitionError } from "@sayyed/booking-engine";
import type { Repos } from "../repos";
import type { NotificationSender } from "../context";
import { notify } from "../notify";

export interface RazorpayWebhookInput {
  /** The exact raw request body bytes as a UTF-8 string — must match what was signed. */
  rawBody: string;
  signature: string | null;
  /** `x-razorpay-event-id` — stable across Razorpay's retries. */
  eventId: string | null;
  webhookSecret: string;
  repos: Repos;
  notificationSender?: NotificationSender | null;
}

export type RazorpayWebhookResult =
  | { ok: true; processed: boolean }
  | { ok: false; status: 400; error: string };

/**
 * Verifies and applies a Razorpay webhook (PRD §8.4). Idempotent per
 * `x-razorpay-event-id` via `processWebhookOnce`; a `payment.captured` event
 * drives the matching booking PENDING_PAYMENT → CONFIRMED.
 */
export async function handleRazorpayWebhook(input: RazorpayWebhookInput): Promise<RazorpayWebhookResult> {
  if (!input.signature) return { ok: false, status: 400, error: "missing signature" };

  try {
    assertWebhookSignature({
      rawBody: input.rawBody,
      signature: input.signature,
      webhookSecret: input.webhookSecret,
    });
  } catch (err) {
    if (err instanceof PaymentSignatureError) {
      return { ok: false, status: 400, error: "invalid signature" };
    }
    throw err;
  }

  if (!input.eventId) return { ok: false, status: 400, error: "missing event id" };

  let event: unknown;
  try {
    event = JSON.parse(input.rawBody);
  } catch {
    return { ok: false, status: 400, error: "invalid JSON body" };
  }

  const result = await processWebhookOnce({
    eventId: input.eventId,
    store: input.repos.processedEvents,
    handler: () => applyPaymentCaptured(event, input.repos, input.notificationSender ?? null),
  });

  return { ok: true, processed: result.processed };
}

function extractCapturedBookingId(event: unknown): string | null {
  if (typeof event !== "object" || event === null) return null;
  const root = event as Record<string, unknown>;
  if (root["event"] !== "payment.captured") return null;

  const payload = root["payload"] as Record<string, unknown> | undefined;
  const payment = payload?.["payment"] as Record<string, unknown> | undefined;
  const entity = payment?.["entity"] as Record<string, unknown> | undefined;
  const notes = entity?.["notes"] as Record<string, unknown> | undefined;
  const bookingId = notes?.["bookingId"];

  return typeof bookingId === "string" ? bookingId : null;
}

async function applyPaymentCaptured(event: unknown, repos: Repos, notificationSender: NotificationSender | null): Promise<void> {
  const bookingId = extractCapturedBookingId(event);
  if (!bookingId) return; // not a payment.captured event we recognise — ignore, not an error

  const booking = await repos.booking.getById(bookingId);
  if (!booking) return; // unknown booking — nothing to do

  if (booking.status === "CONFIRMED") return; // already applied — idempotent no-op

  try {
    assertBookingTransitionAllowed(booking.status, "CONFIRMED", { paymentCaptured: true });
  } catch (err) {
    if (err instanceof BookingTransitionError) return; // illegal from this state — do not crash the webhook
    throw err;
  }

  await repos.booking.setStatus(bookingId, "CONFIRMED");

  // WAL-4 — Razorpay already collected the wallet-discounted `totalPaise`
  // before this webhook ever fires, so unlike the pay-after path, a debit
  // failure here must NOT block confirming a booking the customer already
  // paid for. A failure just leaves the ledger short of this debit — a
  // documented reconciliation gap, not a payment-blocking one.
  if (booking.walletAppliedPaise > 0) {
    try {
      await repos.wallet.debit({
        customerId: booking.customerId,
        amountPaise: booking.walletAppliedPaise,
        reason: "CHECKOUT_REDEMPTION",
        refId: booking.id,
      });
    } catch {
      // swallow — see comment above.
    }
  }

  await notify({ repos, notificationSender }, "BOOKING_CONFIRMED", bookingId, { paymentMode: "PAY_NOW" });
}
