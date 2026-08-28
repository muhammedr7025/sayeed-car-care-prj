import { describe, it, expect } from "vitest";
import { computeCohortRetention } from "./cohort-retention";

describe("computeCohortRetention", () => {
  it("produces the exact expected curve for a synthetic cohort", () => {
    // January cohort: 4 customers. Month 0 = 100% (everyone signed up).
    // Month 1: 3/4 active (75%). Month 2: 2/4 active (50%).
    const customers = [
      { customerId: "c1", signupMonth: "2026-01", activeMonths: ["2026-02", "2026-03"] },
      { customerId: "c2", signupMonth: "2026-01", activeMonths: ["2026-02"] },
      { customerId: "c3", signupMonth: "2026-01", activeMonths: ["2026-02", "2026-03"] },
      { customerId: "c4", signupMonth: "2026-01", activeMonths: [] },
    ];

    const [cohort] = computeCohortRetention(customers, 2);
    expect(cohort).toEqual({
      cohortMonth: "2026-01",
      cohortSize: 4,
      curve: [
        { monthsSinceSignup: 0, retainedPct: 100, cohortSize: 4 },
        { monthsSinceSignup: 1, retainedPct: 75, cohortSize: 4 },
        { monthsSinceSignup: 2, retainedPct: 50, cohortSize: 4 },
      ],
    });
  });

  it("does not divide by zero for a cohort with zero customers", () => {
    expect(computeCohortRetention([], 3)).toEqual([]);
  });

  it("keeps separate cohorts (different signup months) independent", () => {
    const customers = [
      { customerId: "c1", signupMonth: "2026-01", activeMonths: ["2026-02"] },
      { customerId: "c2", signupMonth: "2026-02", activeMonths: [] },
    ];
    const cohorts = computeCohortRetention(customers, 1);
    expect(cohorts.map((c) => c.cohortMonth)).toEqual(["2026-01", "2026-02"]);
    expect(cohorts.find((c) => c.cohortMonth === "2026-01")!.curve[1]).toMatchObject({ retainedPct: 100 });
    expect(cohorts.find((c) => c.cohortMonth === "2026-02")!.curve[1]).toMatchObject({ retainedPct: 0 });
  });

  it("handles a signup month crossing a year boundary", () => {
    const customers = [{ customerId: "c1", signupMonth: "2026-12", activeMonths: ["2027-01"] }];
    const [cohort] = computeCohortRetention(customers, 1);
    expect(cohort!.curve[1]).toMatchObject({ monthsSinceSignup: 1, retainedPct: 100 });
  });

  it("ignores activity outside the requested window", () => {
    const customers = [{ customerId: "c1", signupMonth: "2026-01", activeMonths: ["2026-06"] }];
    const [cohort] = computeCohortRetention(customers, 1);
    expect(cohort!.curve).toHaveLength(2); // months 0 and 1 only
    expect(cohort!.curve[1]).toMatchObject({ retainedPct: 0 });
  });
});
