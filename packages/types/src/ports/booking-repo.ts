import type { Booking } from "../entities/booking";
import type { BookingStatus } from "../domain";

/** A booking draft — the fields the customer supplies plus the priced totals. */
export interface NewBookingDraft {
  customerId: string;
  vehicleId: string;
  addressId: string;
  serviceItemId: string;
  addOnIds: string[];
  slotStartsAt: string;
  slotEndsAt: string;
  /** Correlates to the Pricing Engine result (non-negotiable #3). */
  priceTraceId: string;
  totalPaise: number;
  promoCode?: string;
  /** WAL-4 — already folded into `totalPaise`; the matching wallet debit is
   *  written only once the booking confirms, not at draft time. */
  walletAppliedPaise?: number;
  /** SUB-5 — the subscription this booking will redeem a credit from once
   *  it confirms, not at draft time. */
  subscriptionId?: string;
}

export interface BookingRepo {
  /** Persists a booking in status `DRAFT`. */
  createDraft(draft: NewBookingDraft): Promise<Booking>;
  getOwned(id: string, customerId: string): Promise<Booking | null>;
  /** Unscoped lookup — for internal use (payment webhooks) where no customer
   *  session is available. Never expose this to a customer-facing procedure. */
  getById(id: string): Promise<Booking | null>;
  setStatus(id: string, status: BookingStatus): Promise<Booking>;
  /** Confirms a booking that skips prepay (PAY-3) — sets status `CONFIRMED`
   *  and `paymentMode` `PAY_AFTER` together. The caller has already checked
   *  the zone allows it. */
  confirmPayAfter(id: string): Promise<Booking>;
}
