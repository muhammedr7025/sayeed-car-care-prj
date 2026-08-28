import type { ManagerDashboardRepo, ZoneDashboardSnapshot, JobBoardCard, RoutableJob } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `ManagerDashboardRepo` backed by `Booking`/`Job`/`Address` (MGR-1). A
 *  zone is derived from `Booking.address.zoneId` — `Booking` itself has no
 *  direct zone column. */
export function createPrismaManagerDashboardRepo(prisma: PrismaClient): ManagerDashboardRepo {
  return {
    async getZoneDashboard({ zoneId, rangeStartIso, rangeEndIso, nowIso, slaGraceMinutes }) {
      const bookings = await prisma.booking.findMany({
        where: {
          address: { zoneId },
          slotStartsAt: { gte: new Date(rangeStartIso), lt: new Date(rangeEndIso) },
        },
        select: {
          slotStartsAt: true,
          job: { select: { status: true, arrivedAt: true } },
        },
      });

      const now = Date.parse(nowIso);
      const graceMs = slaGraceMinutes * 60_000;

      const bookingsToday = bookings.length;
      const jobsInProgress = bookings.filter(
        (b) => b.job?.status === "IN_PROGRESS" || b.job?.status === "ADDITIONAL_WORK"
      ).length;
      const completedToday = bookings.filter((b) => b.job?.status === "COMPLETED").length;
      const pendingToday = bookingsToday - completedToday;
      const slaBreaches = bookings.filter((b) => {
        const threshold = b.slotStartsAt.getTime() + graceMs;
        const comparisonMs = b.job?.arrivedAt ? b.job.arrivedAt.getTime() : now;
        return comparisonMs > threshold;
      }).length;

      const snapshot: ZoneDashboardSnapshot = {
        bookingsToday,
        jobsInProgress,
        completedToday,
        pendingToday,
        slaBreaches,
        openEscalations: 0,
      };
      return snapshot;
    },
    async listJobBoard({ zoneId, rangeStartIso, rangeEndIso }) {
      const bookings = await prisma.booking.findMany({
        where: {
          address: { zoneId },
          slotStartsAt: { gte: new Date(rangeStartIso), lt: new Date(rangeEndIso) },
          job: { isNot: null },
        },
        select: {
          id: true,
          slotStartsAt: true,
          vehicle: { select: { make: true, model: true } },
          job: { select: { id: true, status: true, workerId: true, worker: { select: { fullName: true } } } },
        },
      });

      const cards: JobBoardCard[] = [];
      for (const b of bookings) {
        if (!b.job) continue;
        cards.push({
          jobId: b.job.id,
          bookingId: b.id,
          status: b.job.status,
          workerId: b.job.workerId,
          workerName: b.job.worker?.fullName ?? null,
          vehicleMakeModel: `${b.vehicle.make} ${b.vehicle.model}`,
          slotStartsAt: b.slotStartsAt.toISOString(),
        });
      }
      return cards;
    },
    async listRoutableJobs({ zoneId, rangeStartIso, rangeEndIso }) {
      const bookings = await prisma.booking.findMany({
        where: {
          address: { zoneId },
          slotStartsAt: { gte: new Date(rangeStartIso), lt: new Date(rangeEndIso) },
          job: { is: { status: "ASSIGNED" } },
        },
        select: {
          address: { select: { lat: true, lng: true } },
          serviceItem: { select: { durationMinutes: true } },
          job: { select: { id: true } },
        },
      });

      const jobs: RoutableJob[] = [];
      for (const b of bookings) {
        if (!b.job) continue;
        jobs.push({
          jobId: b.job.id,
          addressGeo: { lat: b.address.lat, lng: b.address.lng },
          durationMinutes: b.serviceItem.durationMinutes,
        });
      }
      return jobs;
    },
  };
}
