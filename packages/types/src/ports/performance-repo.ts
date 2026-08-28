/** A worker's operational metrics over a date range (PERF-1). Rating comes
 *  separately from `ReviewRepo.workerSummary` — this repo owns only the
 *  metrics that aren't already someone else's job. */
export interface WorkerPerformanceMetrics {
  workerId: string;
  jobsCompleted: number;
  /** % of completed jobs the worker arrived within `PUNCTUALITY_GRACE_MINUTES`
   *  of the slot start. `0` (not `NaN`) when there's no arrival data in range. */
  punctualityPct: number;
  /** % of the worker's `AdditionalWorkRequest`s that were approved. `0` when
   *  the worker raised none in range. */
  upsellConversionPct: number;
}

export interface PerformanceRepo {
  metricsForWorker(workerId: string, params: { fromIso: string; toIso: string }): Promise<WorkerPerformanceMetrics>;
}
