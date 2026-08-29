import type { VehicleSegment } from "../domain";

export type CustomerSubscriptionStatus = "ACTIVE" | "PAUSED" | "CANCELLED" | "NONE";

/** A customer's marketing-relevant attributes (MKT-1/2) — the pure-function
 *  segment builder in `@sayyed/api` takes an array of these; this repo is
 *  what actually assembles them from real customer/vehicle/subscription/
 *  booking data. */
export interface CustomerSegmentProfile {
  customerId: string;
  zoneId: string | null;
  vehicleSegments: readonly VehicleSegment[];
  subscriptionStatus: CustomerSubscriptionStatus;
  lastBookingAtIso: string | null;
}

/** A customer's signup month and every subsequent month they had ≥1 booking
 *  in (MKT-3/4) — the raw material for `computeCohortRetention`. */
export interface CustomerActivity {
  customerId: string;
  /** "YYYY-MM" */
  signupMonth: string;
  /** "YYYY-MM" months in which this customer had ≥1 booking. */
  activeMonths: readonly string[];
}

export interface MarketingRepo {
  /** Every customer's segment profile, in one pass — the segment builder
   *  filters this in-process rather than pushing per-filter logic into SQL,
   *  since the customer roster is small enough for this to stay cheap. */
  customerProfiles(): Promise<CustomerSegmentProfile[]>;
  /** Every customer's signup month + active months, for the retention
   *  curve (MKT-3/4). */
  customerActivity(): Promise<CustomerActivity[]>;
}
