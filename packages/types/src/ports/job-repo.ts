import type { JobStatus, VehicleSegment, SignOffMethod } from "../domain";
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
  /** The booked service — drives which `ChecklistTemplate` applies (JOB-4). */
  serviceItemId: string;
  /** Set once the job enters `IN_PROGRESS` — the checklist timer's start. */
  startedAt?: string;
  durationMinutes?: number;
  signedOffAt?: string;
  signOffMethod?: SignOffMethod;
  signOffStorageKey?: string;
  /** The worker's last-reported position (GPS-2) — unset until the first update. */
  lastKnownGeo?: GeoPoint;
  lastLocationAt?: string;
}

/** A single job's execution-relevant detail (JOB-2/JOB-3/JOB-4/JOB-5) —
 *  enough to check ownership, geofence arrival, drive the status transition,
 *  and feed the checklist timer. Deliberately excludes raw customer contact
 *  data (non-negotiable #5) — several procedures return this shape
 *  directly, so nothing unsafe may ever be added here. */
export interface JobDetail {
  id: string;
  bookingId: string;
  workerId: string | null;
  status: JobStatus;
  addressGeo: GeoPoint;
  addressLine: string;
  serviceItemId: string;
  startedAt: string | null;
  durationMinutes: number | null;
  /** Handover sign-off timestamp (JOB-5) — `null` until recorded. */
  signedOffAt: string | null;
  /** The worker's last-reported position while EN_ROUTE/ARRIVED (GPS-2) —
   *  `null` until the first update. */
  lastKnownGeo: GeoPoint | null;
  lastLocationAt: string | null;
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
  getById(jobId: string): Promise<JobDetail | null>;
  /**
   * The `Job` for a booking, or `null` if none has been created for it yet
   * (TRK-1/TRK-2) — the fuller sibling of `getStatusByBookingId`, used
   * where the caller also needs the job's `id` (e.g. to look up its
   * photos).
   */
  getByBookingId(bookingId: string): Promise<JobDetail | null>;
  /** Persists a status transition and the matching timestamp column
   *  (`enRouteAt`/`arrivedAt`/`startedAt`/`completedAt`) — the router has
   *  already run `assertTransitionAllowed` before calling this. */
  setStatus(jobId: string, status: JobStatus, atIso: string): Promise<JobDetail>;
  /** Persists the checklist timer's result (JOB-4) once the checklist is
   *  marked complete — computed server-side from `startedAt`, never
   *  client-supplied. */
  setDurationMinutes(jobId: string, minutes: number): Promise<JobDetail>;
  /** Manager dispatch (MGR-2) — creates the `Job` for a booking if none
   *  exists (status `ASSIGNED`) or repoints an existing one's `workerId`
   *  (a mid-flow reassignment keeps the current status). */
  assignWorker(bookingId: string, workerId: string): Promise<JobDetail>;
  /** Persists handover sign-off (JOB-5) — signature (with a storage key
   *  placeholder pending `INF-7`) or an OTP-verified confirmation. */
  recordSignOff(jobId: string, method: SignOffMethod, atIso: string, storageKey?: string): Promise<JobDetail>;
  /**
   * The customer's raw phone number, for dispatching a sign-off OTP only
   * (JOB-5) — never returned in any router response (non-negotiable #5).
   * Distinct from `getById`/`JobDetail` specifically so that shape can never
   * carry it.
   */
  getCustomerPhoneForSignOffOtp(jobId: string): Promise<string | null>;
  /** Persists the worker's latest reported position (GPS-2). The router has
   *  already checked the job is owned and `EN_ROUTE`/`ARRIVED`. */
  updateLocation(jobId: string, geo: GeoPoint, atIso: string): Promise<JobDetail>;
}
