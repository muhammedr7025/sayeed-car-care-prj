import type { BeforePhotoAngle, JobStatus } from "@sayyed/types";

/**
 * Job execution state machine (PRD §8.6 status stepper).
 *
 * Non-negotiable #2 / PRD §9.2, §13: it must be IMPOSSIBLE to progress a job
 * past "Arrived" without a complete multi-angle before-photo set, and that rule
 * is enforced HERE (server-side), not merely hidden in the Worker Portal UI.
 */

export const ALLOWED_TRANSITIONS: Readonly<Record<JobStatus, readonly JobStatus[]>> = {
  ASSIGNED: ["EN_ROUTE"],
  EN_ROUTE: ["ARRIVED"],
  ARRIVED: ["IN_PROGRESS"],
  IN_PROGRESS: ["ADDITIONAL_WORK", "COMPLETED"],
  ADDITIONAL_WORK: ["IN_PROGRESS", "COMPLETED"],
  COMPLETED: [],
};

export interface JobGuardContext {
  /** Angles for which a before-photo asset has been persisted for this job. */
  beforePhotoAnglesCaptured: readonly BeforePhotoAngle[];
  /** Angles the active service requires before work may start. */
  requiredBeforePhotoAngles: readonly BeforePhotoAngle[];
  /** Angles for which an after-photo asset has been persisted for this job. */
  afterPhotoAnglesCaptured: readonly BeforePhotoAngle[];
  /** Angles the active service requires before the job can be completed. */
  requiredAfterPhotoAngles: readonly BeforePhotoAngle[];
  /** Customer (or OTP-authenticated stand-in) sign-off has been recorded
   *  server-side (JOB-5) — never a client-suppliable "I signed" flag alone. */
  signedOff: boolean;
}

export type JobTransitionErrorCode =
  | "ILLEGAL_TRANSITION"
  | "BEFORE_PHOTOS_INCOMPLETE"
  | "AFTER_PHOTOS_INCOMPLETE"
  | "NOT_SIGNED_OFF";

export class JobTransitionError extends Error {
  constructor(
    message: string,
    readonly code: JobTransitionErrorCode,
    readonly from: JobStatus,
    readonly to: JobStatus
  ) {
    super(message);
    this.name = "JobTransitionError";
  }
}

/** Pure predicate: is `from → to` a structurally legal step in the stepper? */
export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return (ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

/** Required before-photo angles not yet present in the captured set. */
export function missingBeforePhotoAngles(ctx: JobGuardContext): BeforePhotoAngle[] {
  const captured = new Set(ctx.beforePhotoAnglesCaptured);
  return ctx.requiredBeforePhotoAngles.filter((angle) => !captured.has(angle));
}

/** Required after-photo angles not yet present in the captured set (JOB-5). */
export function missingAfterPhotoAngles(ctx: JobGuardContext): BeforePhotoAngle[] {
  const captured = new Set(ctx.afterPhotoAnglesCaptured);
  return ctx.requiredAfterPhotoAngles.filter((angle) => !captured.has(angle));
}

/**
 * Server-side guard. Throws `JobTransitionError` unless `from → to` is legal AND
 * every guard for `to` passes.
 *
 * The ARRIVED → IN_PROGRESS guard is the mandatory before-photo check
 * (non-negotiable #2). The `{IN_PROGRESS,ADDITIONAL_WORK} → COMPLETED` guard
 * is its handover-side sibling (JOB-5): mandatory after-photos, then
 * sign-off. Both read only what the server has persisted
 * (`*PhotoAnglesCaptured`, `signedOff`); there is no client-supplied
 * "complete"/"signed" parameter, so the UI cannot wave either through.
 */
export function assertTransitionAllowed(
  from: JobStatus,
  to: JobStatus,
  ctx: JobGuardContext
): void {
  if (!canTransition(from, to)) {
    throw new JobTransitionError(
      `illegal job transition ${from} → ${to}`,
      "ILLEGAL_TRANSITION",
      from,
      to
    );
  }

  if (from === "ARRIVED" && to === "IN_PROGRESS") {
    const missing = missingBeforePhotoAngles(ctx);
    if (missing.length > 0) {
      throw new JobTransitionError(
        `before-photo set incomplete — missing: ${missing.join(", ")}`,
        "BEFORE_PHOTOS_INCOMPLETE",
        from,
        to
      );
    }
  }

  if ((from === "IN_PROGRESS" || from === "ADDITIONAL_WORK") && to === "COMPLETED") {
    const missing = missingAfterPhotoAngles(ctx);
    if (missing.length > 0) {
      throw new JobTransitionError(
        `after-photo set incomplete — missing: ${missing.join(", ")}`,
        "AFTER_PHOTOS_INCOMPLETE",
        from,
        to
      );
    }
    if (!ctx.signedOff) {
      throw new JobTransitionError("job has not been signed off", "NOT_SIGNED_OFF", from, to);
    }
  }
}
