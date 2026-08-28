/** A worker's consumable usage over a window, ready to compare per job. */
export interface WorkerUsageRate {
  workerId: string;
  totalQuantity: number;
  jobCount: number;
}

export interface UsageAnomalyFlag {
  workerId: string;
  usagePerJob: number;
  medianUsagePerJob: number;
  ratioToMedian: number;
  flagged: boolean;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

/**
 * Flags a worker whose per-job consumable usage sits far above the group
 * median (INV2-3) — a wastage/pilferage *signal*, not an accusation. A
 * worker with zero jobs in the window is excluded (nothing to divide by);
 * a lone worker has nothing to compare against and is never flagged.
 */
export function flagUsageAnomalies(rates: readonly WorkerUsageRate[], thresholdRatio = 2): UsageAnomalyFlag[] {
  const withJobs = rates.filter((r) => r.jobCount > 0);
  if (withJobs.length === 0) return [];

  const perJob = withJobs.map((r) => r.totalQuantity / r.jobCount);
  const medianUsagePerJob = median(perJob);

  return withJobs.map((r, i) => {
    const usagePerJob = perJob[i]!;
    const ratioToMedian = medianUsagePerJob === 0 ? (usagePerJob === 0 ? 1 : Infinity) : usagePerJob / medianUsagePerJob;
    return {
      workerId: r.workerId,
      usagePerJob,
      medianUsagePerJob,
      ratioToMedian,
      flagged: withJobs.length > 1 && ratioToMedian > thresholdRatio,
    };
  });
}
