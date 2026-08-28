import type { PerformanceRepo } from "@sayyed/types";
import { PUNCTUALITY_GRACE_MINUTES } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `PerformanceRepo` backed by live `Job`/`Booking`/`AdditionalWorkRequest`
 *  joins (PERF-1) — no denormalized per-worker metrics table to keep in sync. */
export function createPrismaPerformanceRepo(prisma: PrismaClient): PerformanceRepo {
  return {
    async metricsForWorker(workerId, { fromIso, toIso }) {
      const from = new Date(fromIso);
      const to = new Date(toIso);

      const completedJobs = await prisma.job.findMany({
        where: { workerId, status: "COMPLETED", completedAt: { gte: from, lt: to } },
        select: { arrivedAt: true, booking: { select: { slotStartsAt: true } } },
      });

      const withArrival = completedJobs.filter((j) => j.arrivedAt != null);
      const onTime = withArrival.filter(
        (j) => j.arrivedAt!.getTime() - j.booking.slotStartsAt.getTime() <= PUNCTUALITY_GRACE_MINUTES * 60_000,
      );
      const punctualityPct = withArrival.length === 0 ? 0 : Math.round((onTime.length / withArrival.length) * 100);

      const requests = await prisma.additionalWorkRequest.findMany({
        where: { job: { workerId }, createdAt: { gte: from, lt: to } },
        select: { status: true },
      });
      const approved = requests.filter((r) => r.status === "APPROVED");
      const upsellConversionPct = requests.length === 0 ? 0 : Math.round((approved.length / requests.length) * 100);

      return {
        workerId,
        jobsCompleted: completedJobs.length,
        punctualityPct,
        upsellConversionPct,
      };
    },
  };
}
