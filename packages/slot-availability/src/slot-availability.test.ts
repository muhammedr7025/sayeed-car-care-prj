import { describe, it, expect } from "vitest";
import {
  checkSlotAvailability,
  assertSlotBookable,
  SlotUnavailableError,
  type SlotRequest,
  type SlotAvailabilityContext,
} from "./slot-availability";

const slot: SlotRequest = {
  zoneId: "z1",
  startsAt: "2026-09-01T09:00:00+05:30",
  durationMinutes: 90,
};

const ok: SlotAvailabilityContext = {
  activeZoneIds: ["z1", "z2"],
  overlappingAssignments: 1,
  zoneSlotCapacity: 3,
  workerDoubleBooked: false,
  leadTimeMinutes: 240,
  minLeadTimeMinutes: 120,
};

describe("checkSlotAvailability", () => {
  it("accepts a valid in-zone slot with capacity and sufficient lead time", () => {
    const r = checkSlotAvailability(slot, ok);
    expect(r.bookable).toBe(true);
    expect(r.peakSlot).toBe(false);
  });

  it("rejects a slot whose zone is not active (outside service area)", () => {
    expect(checkSlotAvailability({ ...slot, zoneId: "z9" }, ok)).toMatchObject({
      bookable: false,
      reason: "ZONE_INACTIVE",
    });
  });

  it("rejects a slot below the configured minimum lead time", () => {
    expect(checkSlotAvailability(slot, { ...ok, leadTimeMinutes: 60 })).toMatchObject({
      bookable: false,
      reason: "INSUFFICIENT_LEAD_TIME",
    });
  });

  it("rejects a slot when the zone is at worker capacity", () => {
    expect(
      checkSlotAvailability(slot, { ...ok, overlappingAssignments: 3, zoneSlotCapacity: 3 })
    ).toMatchObject({ bookable: false, reason: "ZONE_AT_CAPACITY" });
  });

  it("rejects a slot that double-books an individual worker", () => {
    expect(checkSlotAvailability(slot, { ...ok, workerDoubleBooked: true })).toMatchObject({
      bookable: false,
      reason: "WORKER_DOUBLE_BOOKED",
    });
  });

  it("flags peakSlot without blocking an otherwise bookable slot", () => {
    const r = checkSlotAvailability(slot, { ...ok, isPeakWindow: true });
    expect(r.bookable).toBe(true);
    expect(r.peakSlot).toBe(true);
  });

  it("checks zone, then lead time, then capacity, then double-booking", () => {
    const allBad: SlotAvailabilityContext = {
      activeZoneIds: [],
      overlappingAssignments: 5,
      zoneSlotCapacity: 1,
      workerDoubleBooked: true,
      leadTimeMinutes: 0,
      minLeadTimeMinutes: 120,
    };
    expect(checkSlotAvailability(slot, allBad)).toMatchObject({
      bookable: false,
      reason: "ZONE_INACTIVE",
    });
  });
});

describe("assertSlotBookable", () => {
  it("throws SlotUnavailableError carrying the reason", () => {
    try {
      assertSlotBookable(slot, { ...ok, workerDoubleBooked: true });
      throw new Error("expected assertSlotBookable to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(SlotUnavailableError);
      expect((err as SlotUnavailableError).reason).toBe("WORKER_DOUBLE_BOOKED");
    }
  });

  it("does not throw for a bookable slot", () => {
    expect(() => assertSlotBookable(slot, ok)).not.toThrow();
  });
});
