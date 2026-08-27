import type { JobQueueEntry, JobRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `JobRepo` backed by the `Job`/`Booking` tables (PRD §9.1, §9.2; JOB-1).
 *  Raw customer/vehicle data here is masked by the `job.queue` router before
 *  it ever reaches a response (non-negotiable #5) — this repo just joins. */
export function createPrismaJobRepo(prisma: PrismaClient): JobRepo {
  return {
    async listQueueForWorker(workerId, rangeStartIso, rangeEndIso) {
      const rows = await prisma.job.findMany({
        where: {
          workerId,
          booking: { slotStartsAt: { gte: new Date(rangeStartIso), lt: new Date(rangeEndIso) } },
        },
        include: {
          booking: { include: { customer: true, vehicle: true, address: true } },
        },
        orderBy: { booking: { slotStartsAt: "asc" } },
      });

      const entries: JobQueueEntry[] = rows.map((row) => ({
        jobId: row.id,
        bookingId: row.bookingId,
        workerId: row.workerId as string,
        status: row.status,
        slotStartsAt: row.booking.slotStartsAt.toISOString(),
        customerDisplayName: row.booking.customer.fullName,
        customerPhone: row.booking.customer.phone,
        vehicleSegment: row.booking.vehicle.segment,
        vehicleMakeModel: `${row.booking.vehicle.make} ${row.booking.vehicle.model}`,
        ...(row.booking.vehicle.plate ? { vehiclePlate: row.booking.vehicle.plate } : {}),
        addressLine: row.booking.address.line,
        addressGeo: { lat: row.booking.address.lat, lng: row.booking.address.lng },
      }));
      return entries;
    },
    async getStatusByBookingId(bookingId) {
      const row = await prisma.job.findUnique({ where: { bookingId }, select: { status: true } });
      return row?.status ?? null;
    },
  };
}
