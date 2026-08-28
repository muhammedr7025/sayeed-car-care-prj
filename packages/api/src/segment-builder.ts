import type { VehicleSegment } from "@sayyed/types";

export type CustomerSubscriptionStatus = "ACTIVE" | "PAUSED" | "CANCELLED" | "NONE";

/** A customer's marketing-relevant attributes, denormalized for the segment
 *  builder (MKT-1) — the caller resolves this from vehicles/subscriptions/
 *  bookings; the builder itself never touches a repo. */
export interface CustomerSegmentProfile {
  customerId: string;
  zoneId: string | null;
  vehicleSegments: readonly VehicleSegment[];
  subscriptionStatus: CustomerSubscriptionStatus;
  /** `null` if the customer has never completed a booking. */
  lastBookingAtIso: string | null;
}

export interface SegmentFilter {
  zoneId?: string;
  vehicleSegment?: VehicleSegment;
  subscriptionStatus?: CustomerSubscriptionStatus;
  /** "Churn risk" — no booking within this many days of `nowIso` (or never
   *  booked at all). */
  churnRiskDays?: number;
}

/** Resolves a segment filter to the matching customer ids (MKT-1). Every
 *  filter dimension present is ANDed together; an absent dimension imposes
 *  no constraint at all. */
export function resolveSegment(
  profiles: readonly CustomerSegmentProfile[],
  filter: SegmentFilter,
  nowIso: string,
): string[] {
  const churnCutoffMs = filter.churnRiskDays != null ? Date.parse(nowIso) - filter.churnRiskDays * 86_400_000 : null;

  return profiles
    .filter((p) => filter.zoneId == null || p.zoneId === filter.zoneId)
    .filter((p) => filter.vehicleSegment == null || p.vehicleSegments.includes(filter.vehicleSegment))
    .filter((p) => filter.subscriptionStatus == null || p.subscriptionStatus === filter.subscriptionStatus)
    .filter((p) => churnCutoffMs == null || p.lastBookingAtIso == null || Date.parse(p.lastBookingAtIso) < churnCutoffMs)
    .map((p) => p.customerId);
}
