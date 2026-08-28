import { describe, it, expect } from "vitest";
import { flagUsageAnomalies } from "./inventory-anomaly";

describe("flagUsageAnomalies", () => {
  it("never flags a worker sitting exactly at the median", () => {
    const rates = [
      { workerId: "w1", totalQuantity: 100, jobCount: 10 }, // 10/job
      { workerId: "w2", totalQuantity: 100, jobCount: 10 }, // 10/job
      { workerId: "w3", totalQuantity: 100, jobCount: 10 }, // 10/job
    ];
    const flags = flagUsageAnomalies(rates);
    expect(flags.every((f) => !f.flagged)).toBe(true);
  });

  it("flags a worker whose usage-per-job is far above the group median", () => {
    const rates = [
      { workerId: "w1", totalQuantity: 100, jobCount: 10 }, // 10/job
      { workerId: "w2", totalQuantity: 110, jobCount: 10 }, // 11/job
      { workerId: "w3", totalQuantity: 900, jobCount: 10 }, // 90/job — way above median
    ];
    const flags = flagUsageAnomalies(rates);
    const w3 = flags.find((f) => f.workerId === "w3")!;
    expect(w3.flagged).toBe(true);
    expect(flags.find((f) => f.workerId === "w1")!.flagged).toBe(false);
  });

  it("skips a worker with zero jobs — no divide-by-zero", () => {
    const rates = [
      { workerId: "w1", totalQuantity: 100, jobCount: 10 },
      { workerId: "w2", totalQuantity: 50, jobCount: 0 },
    ];
    const flags = flagUsageAnomalies(rates);
    expect(flags.find((f) => f.workerId === "w2")).toBeUndefined();
    expect(Number.isNaN(flags[0]!.medianUsagePerJob)).toBe(false);
  });

  it("returns an empty list for no workers", () => {
    expect(flagUsageAnomalies([])).toEqual([]);
  });

  it("never flags a single worker (nothing to compare against)", () => {
    const flags = flagUsageAnomalies([{ workerId: "w1", totalQuantity: 9999, jobCount: 1 }]);
    expect(flags[0]!.flagged).toBe(false);
    expect(flags[0]!.ratioToMedian).toBe(1);
  });

  it("computes the median as the average of the two middle values for an even count", () => {
    const rates = [
      { workerId: "w1", totalQuantity: 10, jobCount: 10 }, // 1/job
      { workerId: "w2", totalQuantity: 20, jobCount: 10 }, // 2/job
      { workerId: "w3", totalQuantity: 30, jobCount: 10 }, // 3/job
      { workerId: "w4", totalQuantity: 40, jobCount: 10 }, // 4/job
    ];
    const flags = flagUsageAnomalies(rates);
    expect(flags[0]!.medianUsagePerJob).toBeCloseTo(2.5, 5);
  });

  it("respects a custom threshold ratio", () => {
    const rates = [
      { workerId: "w1", totalQuantity: 100, jobCount: 10 }, // 10/job, median
      { workerId: "w2", totalQuantity: 100, jobCount: 10 },
      { workerId: "w3", totalQuantity: 150, jobCount: 10 }, // 15/job, 1.5x median
    ];
    expect(flagUsageAnomalies(rates, 2).find((f) => f.workerId === "w3")!.flagged).toBe(false);
    expect(flagUsageAnomalies(rates, 1.4).find((f) => f.workerId === "w3")!.flagged).toBe(true);
  });
});
