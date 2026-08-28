/**
 * Service-cadence / "next service due" logic (HIST-1; PRD §8.9). Pure — the
 * repo hands it a vehicle's last completed service date and the recommended
 * cadence, it works out when the next one is due and whether that's now.
 */

/** Fallback cadence when a service doesn't specify its own (a full wash/
 *  detail is roughly quarterly). */
export const DEFAULT_CADENCE_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** ISO date `cadenceDays` after `lastCompletedAtIso`, or `null` if the
 *  vehicle has no completed service yet. */
export function nextServiceDue(params: {
  lastCompletedAtIso: string | null;
  cadenceDays?: number;
}): string | null {
  if (!params.lastCompletedAtIso) return null;
  const cadence = params.cadenceDays ?? DEFAULT_CADENCE_DAYS;
  return new Date(Date.parse(params.lastCompletedAtIso) + cadence * DAY_MS).toISOString();
}

/** Whole days until the next service (negative = overdue), or `null` when
 *  nothing is scheduled. */
export function daysUntilDue(params: { nextDueIso: string | null; nowIso: string }): number | null {
  if (!params.nextDueIso) return null;
  return Math.ceil((Date.parse(params.nextDueIso) - Date.parse(params.nowIso)) / DAY_MS);
}

/** True once `nowIso` has reached (or passed) the due date. */
export function isServiceDue(params: { nextDueIso: string | null; nowIso: string }): boolean {
  const days = daysUntilDue(params);
  return days != null && days <= 0;
}
