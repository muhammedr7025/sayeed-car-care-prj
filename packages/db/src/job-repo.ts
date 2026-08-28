import type { JobQueueEntry, JobRepo, JobDetail } from "@sayyed/types";
import type { JobStatus } from "@sayyed/types";
import type {
  PrismaClient,
  Job as PrismaJob,
  Booking as PrismaBooking,
  Address as PrismaAddress,
} from "@prisma/client";

/** Only these statuses have a dedicated timestamp column on `Job` — ASSIGNED
 *  and ADDITIONAL_WORK don't get one. */
const TIMESTAMP_FIELD_BY_STATUS: Partial<
  Record<JobStatus, "enRouteAt" | "arrivedAt" | "startedAt" | "completedAt">
> = {
  EN_ROUTE: "enRouteAt",
  ARRIVED: "arrivedAt",
  IN_PROGRESS: "startedAt",
  COMPLETED: "completedAt",
};

function toDetail(row: PrismaJob & { booking: PrismaBooking & { address: PrismaAddress } }): JobDetail {
  return {
    id: row.id,
    bookingId: row.bookingId,
    workerId: row.workerId,
    status: row.status,
    addressGeo: { lat: row.booking.address.lat, lng: row.booking.address.lng },
    addressLine: row.booking.address.line,
    serviceItemId: row.booking.serviceItemId,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    durationMinutes: row.durationMinutes ?? null,
    signedOffAt: row.signedOffAt ? row.signedOffAt.toISOString() : null,
    lastKnownGeo:
      row.lastLocationLat != null && row.lastLocationLng != null
        ? { lat: row.lastLocationLat, lng: row.lastLocationLng }
        : null,
    lastLocationAt: row.lastLocationAt ? row.lastLocationAt.toISOString() : null,
  };
}

/** `JobRepo` backed by the `Job`/`Booking` tables (PRD §9.1, §9.2; JOB-1/2/3).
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
        serviceItemId: row.booking.serviceItemId,
        ...(row.startedAt ? { startedAt: row.startedAt.toISOString() } : {}),
        ...(row.durationMinutes != null ? { durationMinutes: row.durationMinutes } : {}),
      }));
      return entries;
    },
    async getStatusByBookingId(bookingId) {
      const row = await prisma.job.findUnique({ where: { bookingId }, select: { status: true } });
      return row?.status ?? null;
    },
    async getByBookingId(bookingId) {
      const row = await prisma.job.findUnique({
        where: { bookingId },
        include: { booking: { include: { address: true } } },
      });
      return row ? toDetail(row) : null;
    },
    async getById(jobId) {
      const row = await prisma.job.findUnique({
        where: { id: jobId },
        include: { booking: { include: { address: true } } },
      });
      return row ? toDetail(row) : null;
    },
    async setStatus(jobId, status, atIso) {
      const timestampField = TIMESTAMP_FIELD_BY_STATUS[status];
      const row = await prisma.job.update({
        where: { id: jobId },
        data: { status, ...(timestampField ? { [timestampField]: new Date(atIso) } : {}) },
        include: { booking: { include: { address: true } } },
      });
      return toDetail(row);
    },
    async setDurationMinutes(jobId, minutes) {
      const row = await prisma.job.update({
        where: { id: jobId },
        data: { durationMinutes: minutes },
        include: { booking: { include: { address: true } } },
      });
      return toDetail(row);
    },
    async assignWorker(bookingId, workerId) {
      const row = await prisma.job.upsert({
        where: { bookingId },
        create: { bookingId, workerId, status: "ASSIGNED" },
        update: { workerId },
        include: { booking: { include: { address: true } } },
      });
      return toDetail(row);
    },
    async recordSignOff(jobId, method, atIso, storageKey) {
      const row = await prisma.job.update({
        where: { id: jobId },
        data: {
          signOffMethod: method,
          signedOffAt: new Date(atIso),
          ...(storageKey ? { signOffStorageKey: storageKey } : {}),
        },
        include: { booking: { include: { address: true } } },
      });
      return toDetail(row);
    },
    async getCustomerPhoneForSignOffOtp(jobId) {
      const row = await prisma.job.findUnique({
        where: { id: jobId },
        select: { booking: { select: { customer: { select: { phone: true } } } } },
      });
      return row?.booking.customer.phone ?? null;
    },
    async updateLocation(jobId, geo, atIso) {
      const row = await prisma.job.update({
        where: { id: jobId },
        data: { lastLocationLat: geo.lat, lastLocationLng: geo.lng, lastLocationAt: new Date(atIso) },
        include: { booking: { include: { address: true } } },
      });
      return toDetail(row);
    },
  };
}
