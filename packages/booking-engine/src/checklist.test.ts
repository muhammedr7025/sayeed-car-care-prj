import { describe, it, expect } from "vitest";
import { missingRequiredSteps, isChecklistComplete, computeDurationMinutes } from "./checklist";

const template = {
  steps: [
    { key: "exterior_foam_wash", label: "Exterior foam wash", required: true },
    { key: "interior_vacuum", label: "Interior vacuum", required: true },
    { key: "tyre_dressing", label: "Tyre dressing", required: false },
  ],
};

describe("missingRequiredSteps", () => {
  it("lists required steps not yet completed", () => {
    expect(missingRequiredSteps(template, [])).toEqual(["exterior_foam_wash", "interior_vacuum"]);
  });

  it("never lists an optional step, even uncompleted", () => {
    expect(missingRequiredSteps(template, ["exterior_foam_wash", "interior_vacuum"])).toEqual([]);
  });

  it("is empty once every required step is completed, regardless of optional ones", () => {
    expect(missingRequiredSteps(template, ["exterior_foam_wash", "interior_vacuum", "tyre_dressing"])).toEqual([]);
  });

  it("ignores an unknown/stale completed key", () => {
    expect(missingRequiredSteps(template, ["some_removed_step"])).toEqual([
      "exterior_foam_wash",
      "interior_vacuum",
    ]);
  });
});

describe("isChecklistComplete", () => {
  it("false while a required step is missing", () => {
    expect(isChecklistComplete(template, ["exterior_foam_wash"])).toBe(false);
  });

  it("true once all required steps are present", () => {
    expect(isChecklistComplete(template, ["exterior_foam_wash", "interior_vacuum"])).toBe(true);
  });
});

describe("computeDurationMinutes", () => {
  it("rounds elapsed time to the nearest whole minute", () => {
    expect(computeDurationMinutes("2026-08-27T10:00:00Z", "2026-08-27T10:32:00Z")).toBe(32);
    expect(computeDurationMinutes("2026-08-27T10:00:00Z", "2026-08-27T10:32:40Z")).toBe(33);
    expect(computeDurationMinutes("2026-08-27T10:00:00Z", "2026-08-27T10:32:20Z")).toBe(32);
  });

  it("clamps to zero rather than going negative on clock skew", () => {
    expect(computeDurationMinutes("2026-08-27T10:32:00Z", "2026-08-27T10:00:00Z")).toBe(0);
  });

  it("is zero for identical timestamps", () => {
    expect(computeDurationMinutes("2026-08-27T10:00:00Z", "2026-08-27T10:00:00Z")).toBe(0);
  });
});
