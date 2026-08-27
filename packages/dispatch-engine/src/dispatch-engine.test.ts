import { describe, it, expect } from "vitest";
import {
  autoAssign,
  eligibleWorkers,
  NoEligibleWorkerError,
  type DispatchRequest,
  type DispatchCandidate,
} from "./dispatch-engine";

const request: DispatchRequest = {
  zoneId: "z1",
  requiredSkillTags: ["ceramic"],
  slotStartsAt: "2026-09-01T09:00:00+05:30",
  maxJobLoad: 3,
};

const mk = (over: Partial<DispatchCandidate>): DispatchCandidate => ({
  workerId: "w",
  zoneId: "z1",
  skillTags: ["ceramic", "interior"],
  distanceMeters: 1000,
  currentJobLoad: 0,
  available: true,
  ...over,
});

describe("autoAssign", () => {
  it("only considers candidates in the request zone", () => {
    const out = autoAssign(request, [
      mk({ workerId: "far", zoneId: "z2", distanceMeters: 10 }),
      mk({ workerId: "near" }),
    ]);
    expect(out.workerId).toBe("near");
  });

  it("excludes unavailable workers and workers at or above maxJobLoad", () => {
    expect(() =>
      autoAssign(request, [
        mk({ workerId: "a", available: false }),
        mk({ workerId: "b", currentJobLoad: 3 }),
      ])
    ).toThrow(NoEligibleWorkerError);
  });

  it("excludes workers missing any required skill tag", () => {
    const req2 = { ...request, requiredSkillTags: ["ceramic", "ppf"] };
    expect(() => autoAssign(req2, [mk({ skillTags: ["ceramic"] })])).toThrow(NoEligibleWorkerError);
  });

  it("picks the nearest eligible worker", () => {
    const out = autoAssign(request, [
      mk({ workerId: "a", distanceMeters: 5000 }),
      mk({ workerId: "b", distanceMeters: 800 }),
      mk({ workerId: "c", distanceMeters: 2000 }),
    ]);
    expect(out.workerId).toBe("b");
  });

  it("breaks distance ties deterministically by workerId", () => {
    const out = autoAssign(request, [
      mk({ workerId: "w_charlie", distanceMeters: 1000 }),
      mk({ workerId: "w_alpha", distanceMeters: 1000 }),
      mk({ workerId: "w_bravo", distanceMeters: 1000 }),
    ]);
    expect(out.workerId).toBe("w_alpha");
  });

  it("returns manualOverride=false for algorithmic output", () => {
    expect(autoAssign(request, [mk({})]).manualOverride).toBe(false);
  });

  it("throws NoEligibleWorkerError (with the request attached) when nobody qualifies", () => {
    try {
      autoAssign(request, []);
      throw new Error("expected autoAssign to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(NoEligibleWorkerError);
      expect((err as NoEligibleWorkerError).request).toBe(request);
    }
  });
});

describe("eligibleWorkers", () => {
  it("returns the eligible shortlist sorted nearest-first", () => {
    const list = eligibleWorkers(request, [
      mk({ workerId: "a", distanceMeters: 900 }),
      mk({ workerId: "z2", zoneId: "z2" }),
      mk({ workerId: "b", distanceMeters: 300 }),
    ]);
    expect(list.map((c) => c.workerId)).toEqual(["b", "a"]);
  });
});
