import type { JobStatus, VehicleSegment } from "./domain";

/**
 * The customer information a worker is allowed to see on a job card (PRD
 * §9.2). There is intentionally NO `phone`/`phoneNumber` field anywhere in
 * this shape (non-negotiable #5).
 *
 * Lives in `@sayyed/types` (a dependency-free leaf) so both `@sayyed/api`
 * (`job.queue`'s return type) and `@sayyed/api-client` (the Worker Portal
 * client's masking contract, `worker.ts`) can share the exact same shape
 * without a workspace dependency cycle (api-client depends on api for the
 * `AppRouter` type, so api can't depend on api-client).
 */
export interface WorkerJobCardCustomer {
  /** Partial name per privacy policy, e.g. "Priya S." */
  displayName: string;
  /** Display-only, e.g. "•••• •• 4821" */
  maskedPhone: string;
  /** Opaque token for click-to-call via the masking proxy — never an MSISDN. */
  callProxyToken: string;
}

export interface WorkerJobCard {
  jobId: string;
  status: JobStatus;
  /** Set once the job reaches `IN_PROGRESS` (JOB-3) — the checklist timer's
   *  start (JOB-4). */
  startedAt?: string;
  customer: WorkerJobCardCustomer;
  vehicle: {
    segment: VehicleSegment;
    makeModel: string;
    /** e.g. "KA •• •• 1234" */
    plateMasked: string;
  };
  addressLine: string;
  mapDeepLink: string;
  specialInstructions: string[];
}
