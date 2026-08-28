import { describe, it, expect } from "vitest";
import { dueForWinBack } from "./win-back";

const NOW = "2026-08-28T00:00:00Z";

describe("dueForWinBack", () => {
  it("selects a customer whose last booking is at least the threshold days ago", () => {
    const due = dueForWinBack({
      customers: [{ customerId: "u_1", lastBookingAtIso: "2026-07-01T00:00:00Z" }],
      nowIso: NOW,
      thresholdDays: 30,
    });
    expect(due).toEqual([{ customerId: "u_1", periodKey: "2026-08" }]);
  });

  it("excludes a customer whose last booking is inside the threshold window", () => {
    const due = dueForWinBack({
      customers: [{ customerId: "u_1", lastBookingAtIso: "2026-08-20T00:00:00Z" }],
      nowIso: NOW,
      thresholdDays: 30,
    });
    expect(due).toEqual([]);
  });

  it("treats exactly the threshold as due (boundary)", () => {
    const due = dueForWinBack({
      customers: [{ customerId: "u_1", lastBookingAtIso: "2026-07-29T00:00:00Z" }],
      nowIso: NOW,
      thresholdDays: 30,
    });
    expect(due).toEqual([{ customerId: "u_1", periodKey: "2026-08" }]);
  });

  it("excludes a customer who has never booked", () => {
    const due = dueForWinBack({
      customers: [{ customerId: "u_1", lastBookingAtIso: null }],
      nowIso: NOW,
      thresholdDays: 30,
    });
    expect(due).toEqual([]);
  });

  it("stamps every due candidate with the same yyyy-mm period key", () => {
    const due = dueForWinBack({
      customers: [
        { customerId: "u_1", lastBookingAtIso: "2026-01-01T00:00:00Z" },
        { customerId: "u_2", lastBookingAtIso: "2026-02-01T00:00:00Z" },
      ],
      nowIso: NOW,
      thresholdDays: 30,
    });
    expect(due).toEqual([
      { customerId: "u_1", periodKey: "2026-08" },
      { customerId: "u_2", periodKey: "2026-08" },
    ]);
  });

  it("returns an empty list for no customers", () => {
    expect(dueForWinBack({ customers: [], nowIso: NOW, thresholdDays: 30 })).toEqual([]);
  });
});
