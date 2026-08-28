import { describe, it, expect } from "vitest";
import { clusterRoutes } from "./route-clustering";

// Koramangala area — three jobs roughly in a line, each 60 min.
const jobA = { jobId: "job_a", geo: { lat: 12.935, lng: 77.624 }, durationMinutes: 60 };
const jobB = { jobId: "job_b", geo: { lat: 12.936, lng: 77.625 }, durationMinutes: 60 };
const jobC = { jobId: "job_c", geo: { lat: 12.99, lng: 77.7 }, durationMinutes: 60 }; // far away

const workerNear = { workerId: "w_near", startGeo: { lat: 12.934, lng: 77.623 }, remainingCapacityMinutes: 480 };
const workerFar = { workerId: "w_far", startGeo: { lat: 12.991, lng: 77.701 }, remainingCapacityMinutes: 480 };

describe("clusterRoutes", () => {
  it("assigns each job to its nearest-starting worker, ordered by worker id", () => {
    const clusters = clusterRoutes([jobA, jobB, jobC], [workerFar, workerNear]);
    // sorted by workerId: w_far, w_near
    expect(clusters.map((c) => c.workerId)).toEqual(["w_far", "w_near"]);

    const farCluster = clusters.find((c) => c.workerId === "w_far")!;
    const nearCluster = clusters.find((c) => c.workerId === "w_near")!;
    expect(farCluster.jobIds).toContain("job_c");
    expect(nearCluster.jobIds).toEqual(expect.arrayContaining(["job_a", "job_b"]));
  });

  it("never exceeds a worker's remaining shift capacity", () => {
    const tightWorker = { workerId: "w1", startGeo: jobA.geo, remainingCapacityMinutes: 60 };
    const clusters = clusterRoutes([jobA, jobB], [tightWorker]);
    expect(clusters[0]!.totalDurationMinutes).toBeLessThanOrEqual(60);
    expect(clusters[0]!.jobIds).toHaveLength(1);
  });

  it("leaves a job unassigned when no worker has capacity for it", () => {
    const noCapacity = { workerId: "w1", startGeo: jobA.geo, remainingCapacityMinutes: 0 };
    const clusters = clusterRoutes([jobA], [noCapacity]);
    expect(clusters[0]!.jobIds).toEqual([]);
  });

  it("is deterministic — the same input always produces the same clusters", () => {
    const jobs = [jobA, jobB, jobC];
    const workers = [workerNear, workerFar];
    expect(clusterRoutes(jobs, workers)).toEqual(clusterRoutes(jobs, workers));
  });

  it("breaks an equidistant tie by job id", () => {
    const equidistant1 = { jobId: "job_x", geo: { lat: 13.0, lng: 77.6 }, durationMinutes: 30 };
    const equidistant2 = { jobId: "job_y", geo: { lat: 13.0, lng: 77.6 }, durationMinutes: 30 };
    const worker = { workerId: "w1", startGeo: { lat: 12.9, lng: 77.5 }, remainingCapacityMinutes: 30 };
    const clusters = clusterRoutes([equidistant2, equidistant1], [worker]);
    expect(clusters[0]!.jobIds).toEqual(["job_x"]);
  });

  it("does not mutate its input arrays", () => {
    const jobs = [jobA, jobB];
    const workers = [workerNear];
    const jobsCopy = [...jobs];
    const workersCopy = [...workers];
    clusterRoutes(jobs, workers);
    expect(jobs).toEqual(jobsCopy);
    expect(workers).toEqual(workersCopy);
  });

  it("returns an empty cluster list for no workers", () => {
    expect(clusterRoutes([jobA], [])).toEqual([]);
  });
});
