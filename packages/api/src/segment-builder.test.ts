import { describe, it, expect } from "vitest";
import { resolveSegment, type CustomerSegmentProfile } from "./segment-builder";

const NOW = "2026-08-28T00:00:00Z";

const profiles: CustomerSegmentProfile[] = [
  {
    customerId: "c1",
    zoneId: "z1",
    vehicleSegments: ["LUXURY"],
    subscriptionStatus: "ACTIVE",
    lastBookingAtIso: "2026-08-20T00:00:00Z", // 8 days ago
  },
  {
    customerId: "c2",
    zoneId: "z1",
    vehicleSegments: ["HATCHBACK"],
    subscriptionStatus: "NONE",
    lastBookingAtIso: "2026-01-01T00:00:00Z", // long ago — churn risk
  },
  {
    customerId: "c3",
    zoneId: "z2",
    vehicleSegments: ["SUV", "LUXURY"],
    subscriptionStatus: "PAUSED",
    lastBookingAtIso: null, // never booked — also churn risk
  },
];

describe("resolveSegment", () => {
  it("filters by zone alone", () => {
    expect(resolveSegment(profiles, { zoneId: "z1" }, NOW)).toEqual(["c1", "c2"]);
  });

  it("filters by vehicle segment (a customer with multiple vehicle segments matches on any)", () => {
    expect(resolveSegment(profiles, { vehicleSegment: "LUXURY" }, NOW)).toEqual(["c1", "c3"]);
  });

  it("filters by subscription status", () => {
    expect(resolveSegment(profiles, { subscriptionStatus: "ACTIVE" }, NOW)).toEqual(["c1"]);
  });

  it("filters by churn risk — no booking within N days, including never-booked", () => {
    expect(resolveSegment(profiles, { churnRiskDays: 30 }, NOW)).toEqual(["c2", "c3"]);
  });

  it("combines every dimension as AND", () => {
    expect(resolveSegment(profiles, { zoneId: "z1", subscriptionStatus: "NONE", churnRiskDays: 30 }, NOW)).toEqual([
      "c2",
    ]);
  });

  it("returns everyone when no filter is given", () => {
    expect(resolveSegment(profiles, {}, NOW)).toEqual(["c1", "c2", "c3"]);
  });

  it("returns an empty list when nobody matches", () => {
    expect(resolveSegment(profiles, { zoneId: "zone_nowhere" }, NOW)).toEqual([]);
  });

  it("returns an empty list for an empty customer set", () => {
    expect(resolveSegment([], { zoneId: "z1" }, NOW)).toEqual([]);
  });
});
