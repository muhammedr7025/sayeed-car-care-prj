import type { ChecklistTemplate } from "@sayyed/types";

/**
 * Checklist domain rules (JOB-4; PRD §9.2, §11.6) — kept as pure functions
 * here, mirroring `missingBeforePhotoAngles`'s role for the before-photo
 * guard (non-negotiable #2's sibling rule for job completion). The router
 * calls `missingRequiredSteps` before persisting a "checklist complete"
 * state; there is no client-suppliable "complete" flag that skips it.
 */

/** Required step keys from `template` not yet present in `completedStepKeys`. */
export function missingRequiredSteps(
  template: Pick<ChecklistTemplate, "steps">,
  completedStepKeys: readonly string[]
): string[] {
  const completed = new Set(completedStepKeys);
  return template.steps.filter((step) => step.required && !completed.has(step.key)).map((step) => step.key);
}

/** Every required step in `template` is present in `completedStepKeys`. */
export function isChecklistComplete(
  template: Pick<ChecklistTemplate, "steps">,
  completedStepKeys: readonly string[]
): boolean {
  return missingRequiredSteps(template, completedStepKeys).length === 0;
}

/**
 * Elapsed whole minutes between `startedAtIso` and `endedAtIso` — feeds
 * `Job.durationMinutes` (JOB-4) when the checklist is marked complete.
 * Clamped to zero so clock skew never persists a negative duration.
 */
export function computeDurationMinutes(startedAtIso: string, endedAtIso: string): number {
  const ms = Date.parse(endedAtIso) - Date.parse(startedAtIso);
  return Math.max(0, Math.round(ms / 60_000));
}
