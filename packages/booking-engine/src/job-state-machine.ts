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
}

export type JobTransitionErrorCode = "ILLEGAL_TRANSITION" | "BEFORE_PHOTOS_INCOMPLETE";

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

/**
 * Server-side guard. Throws `JobTransitionError` unless `from → to` is legal AND
 * every guard for `to` passes.
 *
 * The ARRIVED → IN_PROGRESS guard is the mandatory before-photo check. It reads
 * only what the server has persisted (`beforePhotoAnglesCaptured`); there is no
 * client-supplied "photos complete" parameter, so the UI cannot wave it through.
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
}
