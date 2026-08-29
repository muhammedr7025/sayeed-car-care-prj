import type { AdminReportsRepo, RevenueBucket, RevenueSummary } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

const REVENUE_STATUSES = ["CONFIRMED", "WORKER_ASSIGNED", "IN_SERVICE", "COMPLETED"] as const;

/** `AdminReportsRepo` backed by `Booking` + `Address.zoneId` (ADM-5). */
export function createPrismaAdminReportsRepo(prisma: PrismaClient): AdminReportsRepo {
  return {
    async revenueSummary({ fromIso, toIso }): Promise<RevenueSummary> {
      const bookings = await prisma.booking.findMany({
        where: {
          status: { in: [...REVENUE_STATUSES] },
          createdAt: { gte: new Date(fromIso), lt: new Date(toIso) },
        },
        select: { totalPaise: true, serviceItemId: true, address: { select: { zoneId: true } } },
      });

      const roll = (keyOf: (b: (typeof bookings)[number]) => string): RevenueBucket[] => {
        const map = new Map<string, RevenueBucket>();
        for (const b of bookings) {
          const key = keyOf(b);
          const bucket = map.get(key) ?? { key, totalPaise: 0, bookingCount: 0 };
          bucket.totalPaise += b.totalPaise;
          bucket.bookingCount += 1;
          map.set(key, bucket);
        }
        return [...map.values()].sort((a, b) => b.totalPaise - a.totalPaise);
      };

      return {
        totalPaise: bookings.reduce((s, b) => s + b.totalPaise, 0),
        bookingCount: bookings.length,
        byZone: roll((b) => b.address.zoneId ?? "unzoned"),
        byService: roll((b) => b.serviceItemId),
      };
    },
    async dailyBookingCounts({ zoneId, fromDate, toDate }) {
      const bookings = await prisma.booking.findMany({
        where: {
          status: { in: [...REVENUE_STATUSES] },
          address: { zoneId },
          slotStartsAt: { gte: new Date(`${fromDate}T00:00:00Z`), lt: new Date(`${toDate}T23:59:59.999Z`) },
        },
        select: { slotStartsAt: true },
      });

      const counts = new Map<string, number>();
      for (const b of bookings) {
        const date = b.slotStartsAt.toISOString().slice(0, 10);
        counts.set(date, (counts.get(date) ?? 0) + 1);
      }
      return [...counts.entries()]
        .map(([date, bookingCount]) => ({ date, bookingCount }))
        .sort((a, b) => a.date.localeCompare(b.date));
    },
  };
}
