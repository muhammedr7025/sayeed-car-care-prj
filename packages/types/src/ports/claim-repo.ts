import type { DamageClaim, DamageClaimStatus } from "../entities/damage-claim";

export interface NewDamageClaim {
  bookingId: string;
  jobId: string;
  customerId: string;
  description: string;
}

export type DamageClaimPatch = Partial<
  Pick<DamageClaim, "status" | "managerId" | "managerRecommendsApprove" | "compensationPaise" | "resolvedByAdminId">
>;

/** Damage-claim persistence (CLAIM-1). */
export interface ClaimRepo {
  create(input: NewDamageClaim): Promise<DamageClaim>;
  getById(id: string): Promise<DamageClaim | null>;
  /** An `OPEN` or `UNDER_REVIEW` claim already on this booking, if any — at
   *  most one *active* claim per booking at a time (CLAIM-2); a booking can
   *  still accumulate multiple `REJECTED`/`COMPENSATED` claims over time. */
  getActiveForBooking(bookingId: string): Promise<DamageClaim | null>;
  listForCustomer(customerId: string): Promise<DamageClaim[]>;
  /** Claims on bookings in `zoneId` with any of `statuses` (CLAIM-3's
   *  manager queue) — a live join through the booking's address, same
   *  convention as `ConsumableRepo`/`QcRepo`'s zone-scoping. */
  listForZone(zoneId: string, statuses: readonly DamageClaimStatus[]): Promise<DamageClaim[]>;
  /** Every claim with any of `statuses`, city-wide (CLAIM-4's admin queue). */
  listAll(statuses: readonly DamageClaimStatus[]): Promise<DamageClaim[]>;
  patch(id: string, patch: DamageClaimPatch): Promise<DamageClaim>;
}
