import type { GeoPoint } from "@sayyed/types";
import { haversineMeters } from "@sayyed/geo";

/**
 * Route clustering — a manager's daily route plan (RTE-1, PRD §10.2). A
 * greedy nearest-neighbor match, not a TSP solver (the build prompt
 * explicitly doesn't ask for one): at each step, assign whichever remaining
 * (job, worker) pair is closest — by the worker's *current* position, which
 * moves to each job it's assigned — among pairs the worker still has shift
 * capacity for. This is job-centric, not worker-centric, specifically so one
 * worker's abundant capacity can't vacuum up jobs that sit right next to a
 * different worker. Pure and deterministic: a tie is broken by `workerId`
 * then `jobId`, so the same input always produces the same clusters.
 */

export interface RouteJob {
  jobId: string;
  geo: GeoPoint;
  /** On-site time this job will take, in minutes. */
  durationMinutes: number;
}

export interface RouteWorker {
  workerId: string;
  startGeo: GeoPoint;
  /** Minutes left in this worker's shift available for new jobs. */
  remainingCapacityMinutes: number;
}

export interface RouteCluster {
  workerId: string;
  /** Job ids in visiting order. */
  jobIds: string[];
  totalDurationMinutes: number;
}

export function clusterRoutes(jobs: readonly RouteJob[], workers: readonly RouteWorker[]): RouteCluster[] {
  const remaining = [...jobs];
  const sortedWorkers = [...workers].sort((a, b) => a.workerId.localeCompare(b.workerId));

  const clusters = new Map<string, RouteCluster>(
    sortedWorkers.map((w) => [w.workerId, { workerId: w.workerId, jobIds: [], totalDurationMinutes: 0 }]),
  );
  const position = new Map<string, GeoPoint>(sortedWorkers.map((w) => [w.workerId, w.startGeo]));
  const capacityLeft = new Map<string, number>(sortedWorkers.map((w) => [w.workerId, w.remainingCapacityMinutes]));

  for (;;) {
    let best: { workerIndex: number; jobIndex: number; distance: number } | null = null;

    for (let wi = 0; wi < sortedWorkers.length; wi += 1) {
      const worker = sortedWorkers[wi]!;
      const capacity = capacityLeft.get(worker.workerId)!;
      const from = position.get(worker.workerId)!;

      for (let ji = 0; ji < remaining.length; ji += 1) {
        const job = remaining[ji]!;
        if (job.durationMinutes > capacity) continue;

        const distance = haversineMeters(from, job.geo);
        if (
          !best ||
          distance < best.distance ||
          (distance === best.distance &&
            (worker.workerId < sortedWorkers[best.workerIndex]!.workerId ||
              (worker.workerId === sortedWorkers[best.workerIndex]!.workerId && job.jobId < remaining[best.jobIndex]!.jobId)))
        ) {
          best = { workerIndex: wi, jobIndex: ji, distance };
        }
      }
    }

    if (!best) break;

    const worker = sortedWorkers[best.workerIndex]!;
    const [job] = remaining.splice(best.jobIndex, 1);
    const cluster = clusters.get(worker.workerId)!;
    cluster.jobIds.push(job!.jobId);
    cluster.totalDurationMinutes += job!.durationMinutes;
    capacityLeft.set(worker.workerId, capacityLeft.get(worker.workerId)! - job!.durationMinutes);
    position.set(worker.workerId, job!.geo);
  }

  return sortedWorkers.map((w) => clusters.get(w.workerId)!);
}
