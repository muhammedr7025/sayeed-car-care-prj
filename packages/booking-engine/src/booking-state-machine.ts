import type { BookingStatus } from "@sayyed/types";

export { BOOKING_STATUSES } from "@sayyed/types";
export type { BookingStatus } from "@sayyed/types";

/**
 * Booking lifecycle state machine (PRD §12 "Booking Engine", §5 reference flow).
 *
 * Distinct from the Job execution machine in `job-state-machine.ts`:
 *   - Booking  = payment, scheduling, cancellation, no-show, refund (this file)
 *   - Job      = the worker's on-site flow; runs while the booking is IN_SERVICE
 *
 * Slot-availability / capacity checks live in `@sayyed/slot-availability`.
 */

export const ALLOWED_BOOKING_TRANSITIONS: Readonly<
  Record<BookingStatus, readonly BookingStatus[]>
> = {
  // DRAFT → CONFIRMED skips PENDING_PAYMENT for a pay-after-service booking
  // (PAY-3) — guarded below on `payAfterAllowed`.
  DRAFT: ["PENDING_PAYMENT", "CONFIRMED", "CANCELLED"],
  PENDING_PAYMENT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["WORKER_ASSIGNED", "CANCELLED"],
  WORKER_ASSIGNED: ["IN_SERVICE", "CANCELLED", "NO_SHOW"],
  IN_SERVICE: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export interface BookingGuardContext {
  /** True once a Razorpay payment for this booking has been captured. */
  paymentCaptured?: boolean;
  /** True when the booking's zone permits pay-after-service (PAY-3) — the
   *  only way `DRAFT → CONFIRMED` (skipping PENDING_PAYMENT) is legal. */
  payAfterAllowed?: boolean;
}

export type BookingTransitionErrorCode =
  | "ILLEGAL_TRANSITION"
  | "PAYMENT_NOT_CAPTURED"
  | "PAY_AFTER_NOT_ALLOWED";

export class BookingTransitionError extends Error {
  constructor(
    message: string,
    readonly code: BookingTransitionErrorCode,
    readonly from: BookingStatus,
    readonly to: BookingStatus
  ) {
    super(message);
    this.name = "BookingTransitionError";
  }
}

/** Pure predicate: is `from → to` a structurally legal step in the lifecycle? */
export function canBookingTransition(from: BookingStatus, to: BookingStatus): boolean {
  return (ALLOWED_BOOKING_TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Throws `BookingTransitionError` unless `from → to` is legal and its guards pass.
 *
 * Prepay is the default (PRD §6): a booking cannot become CONFIRMED until its
 * payment is captured. Cancellation refund policy is the Payments Engine's
 * concern, not this machine's.
 */
export function assertBookingTransitionAllowed(
  from: BookingStatus,
  to: BookingStatus,
  ctx: BookingGuardContext = {}
): void {
  if (!canBookingTransition(from, to)) {
    throw new BookingTransitionError(
      `illegal booking transition ${from} → ${to}`,
      "ILLEGAL_TRANSITION",
      from,
      to
    );
  }

  if (from === "PENDING_PAYMENT" && to === "CONFIRMED" && ctx.paymentCaptured !== true) {
    throw new BookingTransitionError(
      "cannot confirm a booking before its payment is captured (prepay default)",
      "PAYMENT_NOT_CAPTURED",
      from,
      to
    );
  }

  if (from === "DRAFT" && to === "CONFIRMED" && ctx.payAfterAllowed !== true) {
    throw new BookingTransitionError(
      "a booking can only skip payment (DRAFT → CONFIRMED) where its zone allows pay-after-service",
      "PAY_AFTER_NOT_ALLOWED",
      from,
      to
    );
  }
}
