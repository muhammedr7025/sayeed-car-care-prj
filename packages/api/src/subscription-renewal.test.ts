import { describe, it, expect } from "vitest";
import { dueForRenewal } from "./subscription-renewal";

describe("dueForRenewal", () => {
  it("selects ACTIVE subscriptions whose currentPeriodEnd has passed", () => {
    const due = dueForRenewal({
      subscriptions: [{ id: "sub_1", status: "ACTIVE", currentPeriodEndIso: "2026-08-01T00:00:00Z" }],
      nowIso: "2026-08-28T00:00:00Z",
    });
    expect(due).toEqual(["sub_1"]);
  });

  it("excludes ACTIVE subscriptions still inside their current period", () => {
    const due = dueForRenewal({
      subscriptions: [{ id: "sub_1", status: "ACTIVE", currentPeriodEndIso: "2026-09-28T00:00:00Z" }],
      nowIso: "2026-08-28T00:00:00Z",
    });
    expect(due).toEqual([]);
  });

  it("excludes PAUSED and CANCELLED subscriptions even past their period end", () => {
    const due = dueForRenewal({
      subscriptions: [
        { id: "sub_paused", status: "PAUSED", currentPeriodEndIso: "2026-08-01T00:00:00Z" },
        { id: "sub_cancelled", status: "CANCELLED", currentPeriodEndIso: "2026-08-01T00:00:00Z" },
      ],
      nowIso: "2026-08-28T00:00:00Z",
    });
    expect(due).toEqual([]);
  });

  it("treats a currentPeriodEnd exactly equal to now as due", () => {
    const due = dueForRenewal({
      subscriptions: [{ id: "sub_1", status: "ACTIVE", currentPeriodEndIso: "2026-08-28T00:00:00Z" }],
      nowIso: "2026-08-28T00:00:00Z",
    });
    expect(due).toEqual(["sub_1"]);
  });

  it("returns an empty list for no subscriptions", () => {
    expect(dueForRenewal({ subscriptions: [], nowIso: "2026-08-28T00:00:00Z" })).toEqual([]);
  });
});
