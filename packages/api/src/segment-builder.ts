import type { CustomerSegmentProfile, CustomerSubscriptionStatus, VehicleSegment } from "@sayyed/types";

// MKT-2 — the profile shape moved to `@sayyed/types` (`MarketingRepo`) once a
// real repo needed to produce it; re-exported here so existing imports of
// `./segment-builder` keep working unchanged.
export type { CustomerSegmentProfile, CustomerSubscriptionStatus };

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
