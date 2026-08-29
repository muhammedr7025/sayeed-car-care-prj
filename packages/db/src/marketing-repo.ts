import type {
  MarketingRepo,
  CustomerSegmentProfile,
  CustomerSubscriptionStatus,
  VehicleSegment,
  CustomerActivity,
} from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** UTC "YYYY-MM" for a Date — cohort months are calendar months, matching
 *  `computeCohortRetention`'s own "YYYY-MM" convention. */
function yyyymm(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** `MarketingRepo` backed by `User`/`Address`/`Vehicle`/`Subscription`/`Booking`
 *  (MKT-2). A customer's `zoneId` comes from their most recently created
 *  address — a stated simplification for a customer with multiple addresses
 *  across different zones, which the segment builder has no concept of
 *  "primary address" to resolve otherwise. */
export function createPrismaMarketingRepo(prisma: PrismaClient): MarketingRepo {
  return {
    async customerProfiles() {
      const users = await prisma.user.findMany({
        where: { role: "customer" },
        select: {
          id: true,
          addresses: { select: { zoneId: true }, orderBy: { createdAt: "desc" }, take: 1 },
          vehicles: { select: { segment: true } },
          subscriptions: { select: { status: true }, orderBy: { createdAt: "desc" }, take: 1 },
          bookings: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      });

      const profiles: CustomerSegmentProfile[] = users.map((u) => ({
        customerId: u.id,
        zoneId: u.addresses[0]?.zoneId ?? null,
        vehicleSegments: u.vehicles.map((v) => v.segment as VehicleSegment),
        subscriptionStatus: (u.subscriptions[0]?.status as CustomerSubscriptionStatus | undefined) ?? "NONE",
        lastBookingAtIso: u.bookings[0]?.createdAt.toISOString() ?? null,
      }));
      return profiles;
    },
    async customerActivity() {
      const users = await prisma.user.findMany({
        where: { role: "customer" },
        select: {
          id: true,
          createdAt: true,
          bookings: { select: { createdAt: true } },
        },
      });

      const activity: CustomerActivity[] = users.map((u) => ({
        customerId: u.id,
        signupMonth: yyyymm(u.createdAt),
        activeMonths: [...new Set(u.bookings.map((b) => yyyymm(b.createdAt)))].sort(),
      }));
      return activity;
    },
  };
}
