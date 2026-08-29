import type { SchedulingRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** Booking states that occupy a worker slot. */
const OCCUPYING_STATUSES = ["CONFIRMED", "WORKER_ASSIGNED", "IN_SERVICE"] as const;

/** `SchedulingRepo` backed by `Zone` + `Booking` (PRD §8.3, §10.2). */
export function createPrismaSchedulingRepo(prisma: PrismaClient): SchedulingRepo {
  return {
    async isZoneActive(zoneId) {
      const zone = await prisma.zone.findUnique({
        where: { id: zoneId },
        select: { active: true },
      });
      return zone?.active ?? false;
    },
    async zoneCapacity(zoneId) {
      const zone = await prisma.zone.findUnique({
        where: { id: zoneId },
        select: { workerCapacity: true },
      });
      return zone?.workerCapacity ?? 0;
    },
    async zonePayAfterEnabled(zoneId) {
      const zone = await prisma.zone.findUnique({
        where: { id: zoneId },
        select: { payAfterEnabled: true },
      });
      return zone?.payAfterEnabled ?? false;
    },
    async overlappingAssignments(zoneId, startsAtIso, endsAtIso) {
      return prisma.booking.count({
        where: {
          address: { zoneId },
          status: { in: [...OCCUPYING_STATUSES] },
          slotStartsAt: { lt: new Date(endsAtIso) },
          slotEndsAt: { gt: new Date(startsAtIso) },
        },
      });
    },
    async zoneSchedulingConfig(zoneId) {
      const zone = await prisma.zone.findUnique({
        where: { id: zoneId },
        select: { schedulingConfig: true },
      });
      return (zone?.schedulingConfig as Record<string, unknown> | null) ?? null;
    },
  };
}
