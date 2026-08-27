/**
 * Worker-assignment algorithm (PRD §9.1, §10.2, §12; build prompt §5).
 *
 * Phase 0: interface + baseline nearest-eligible match, locked by tests.
 * Phase 1: manual assignment is primary; this is the fallback.
 * Phase 2: route-aware auto-dispatch. A Manager override always wins.
 *
 * Pure and stateless.
 */

export interface DispatchCandidate {
  workerId: string;
  zoneId: string;
  skillTags: readonly string[];
  /** Straight-line or route distance from the job, in metres. */
  distanceMeters: number;
  /** Jobs already assigned to this worker in the target slot window. */
  currentJobLoad: number;
  /** Worker is checked in and available for the slot. */
  available: boolean;
}

export interface DispatchRequest {
  zoneId: string;
  requiredSkillTags: readonly string[];
  /** ISO 8601 slot start. */
  slotStartsAt: string;
  /** Max jobs a worker may hold in the slot window. */
  maxJobLoad: number;
}

export interface DispatchResult {
  workerId: string;
  /** Human-readable explanation for the Manager dashboard. */
  reason: string;
  /** Always false for algorithmic output; set true only by a Manager override. */
  manualOverride: false;
}

export class NoEligibleWorkerError extends Error {
  constructor(readonly request: DispatchRequest) {
    super(`no eligible worker for a ${request.zoneId} job at ${request.slotStartsAt}`);
    this.name = "NoEligibleWorkerError";
  }
}

/** The eligible candidates, sorted nearest-first with a deterministic tie-break. */
export function eligibleWorkers(
  request: DispatchRequest,
  candidates: readonly DispatchCandidate[]
): DispatchCandidate[] {
  return candidates
    .filter(
      (c) =>
        c.zoneId === request.zoneId &&
        c.available &&
        c.currentJobLoad < request.maxJobLoad &&
        request.requiredSkillTags.every((tag) => c.skillTags.includes(tag))
    )
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.workerId.localeCompare(b.workerId));
}

/**
 * Picks the best eligible worker: same zone, available, has every required skill,
 * under `maxJobLoad`; nearest wins, ties broken by `workerId`.
 * Throws `NoEligibleWorkerError` when none qualify.
 */
export function autoAssign(
  request: DispatchRequest,
  candidates: readonly DispatchCandidate[]
): DispatchResult {
  const [winner] = eligibleWorkers(request, candidates);
  if (!winner) {
    throw new NoEligibleWorkerError(request);
  }
  return {
    workerId: winner.workerId,
    reason: `nearest eligible worker in ${request.zoneId} — ${winner.distanceMeters}m, load ${winner.currentJobLoad}/${request.maxJobLoad}`,
    manualOverride: false,
  };
}
