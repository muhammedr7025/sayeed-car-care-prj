import { describe, it, expect } from "vitest";
import {
  nextServiceDue,
  daysUntilDue,
  isServiceDue,
  DEFAULT_CADENCE_DAYS,
} from "./service-cadence";

describe("nextServiceDue", () => {
  it("adds the cadence to the last completed date", () => {
    expect(nextServiceDue({ lastCompletedAtIso: "2026-08-01T00:00:00.000Z", cadenceDays: 30 })).toBe(
      "2026-08-31T00:00:00.000Z"
    );
  });

  it("uses the default cadence when none is given", () => {
    const due = nextServiceDue({ lastCompletedAtIso: "2026-01-01T00:00:00.000Z" });
    const expected = new Date(Date.parse("2026-01-01T00:00:00.000Z") + DEFAULT_CADENCE_DAYS * 86_400_000);
    expect(due).toBe(expected.toISOString());
  });

  it("is null when the vehicle has never been serviced", () => {
    expect(nextServiceDue({ lastCompletedAtIso: null })).toBeNull();
  });
});

describe("daysUntilDue / isServiceDue", () => {
  it("counts whole days remaining", () => {
    expect(
      daysUntilDue({ nextDueIso: "2026-08-10T00:00:00.000Z", nowIso: "2026-08-01T00:00:00.000Z" })
    ).toBe(9);
  });

  it("is negative and 'due' once overdue", () => {
    const args = { nextDueIso: "2026-08-01T00:00:00.000Z", nowIso: "2026-08-05T00:00:00.000Z" };
    expect(daysUntilDue(args)).toBe(-4);
    expect(isServiceDue(args)).toBe(true);
  });

  it("is 'due' exactly on the due date", () => {
    const args = { nextDueIso: "2026-08-01T00:00:00.000Z", nowIso: "2026-08-01T00:00:00.000Z" };
    expect(isServiceDue(args)).toBe(true);
  });

  it("is not due while there's time left, and null when nothing is scheduled", () => {
    expect(isServiceDue({ nextDueIso: "2026-09-01T00:00:00.000Z", nowIso: "2026-08-01T00:00:00.000Z" })).toBe(false);
    expect(daysUntilDue({ nextDueIso: null, nowIso: "2026-08-01T00:00:00.000Z" })).toBeNull();
    expect(isServiceDue({ nextDueIso: null, nowIso: "2026-08-01T00:00:00.000Z" })).toBe(false);
  });
});
