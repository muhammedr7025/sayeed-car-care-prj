import type { JobStatus, VehicleSegment } from "../domain";
import type { GeoPoint } from "../primitives";

/**
 * Raw (unmasked) job-queue data for one job (WKR-1/JOB-1). This is an
 * internal shape only — `customerDisplayName`/`customerPhone` are masked by
 * the `job.queue` router into a `WorkerJobCard` before ever reaching a
 * response (non-negotiable #5); nothing at this layer should be returned to
 * a client directly.
 */
export interface JobQueueEntry {
  jobId: string;
  bookingId: string;
  workerId: string;
  status: JobStatus;
  slotStartsAt: string;
  customerDisplayName: string;
  customerPhone: string;
  vehicleSegment: VehicleSegment;
  vehicleMakeModel: string;
  vehiclePlate?: string;
  addressLine: string;
  addressGeo: GeoPoint;
}

export interface JobRepo {
  /**
   * Jobs assigned to `workerId` whose booking's slot falls in
   * `[rangeStartIso, rangeEndIso)`, ordered by `slotStartsAt` — an MVP proxy
   * for "route order" (real route optimization is Phase 2, PRD §17).
   */
  listQueueForWorker(workerId: string, rangeStartIso: string, rangeEndIso: string): Promise<JobQueueEntry[]>;
  /**
   * The Job's current status for a booking, or `null` if no Job has been
   * created for it yet (TRK-1) — the common case until dispatch (MGR-2)
   * exists. `booking.get` uses this to decide between a booking-status
   * message and the `StatusStepper`.
   */
  getStatusByBookingId(bookingId: string): Promise<JobStatus | null>;
}
