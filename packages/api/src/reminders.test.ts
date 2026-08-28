import { describe, it, expect } from "vitest";
import { dueReminders } from "./reminders";

const NOW = "2026-09-01T09:00:00.000Z";

describe("dueReminders", () => {
  it("is due for T1_DAY just inside the 24h boundary", () => {
    const bookings = [{ bookingId: "bk_1", slotStartsAtIso: "2026-09-02T08:00:00.000Z" }]; // 23h away
    expect(dueReminders({ bookings, nowIso: NOW })).toEqual([
      { bookingId: "bk_1", kind: "BOOKING_REMINDER_T1_DAY" },
    ]);
  });

  it("is not yet due more than 24h out", () => {
    const bookings = [{ bookingId: "bk_1", slotStartsAtIso: "2026-09-03T09:00:00.000Z" }]; // 48h away
    expect(dueReminders({ bookings, nowIso: NOW })).toEqual([]);
  });

  it("is not due for a slot already past", () => {
    const bookings = [{ bookingId: "bk_1", slotStartsAtIso: "2026-09-01T08:00:00.000Z" }]; // 1h ago
    expect(dueReminders({ bookings, nowIso: NOW })).toEqual([]);
  });

  it("fires both T1_DAY and T1_HOUR once a slot is within the hour", () => {
    const bookings = [{ bookingId: "bk_1", slotStartsAtIso: "2026-09-01T09:30:00.000Z" }]; // 30 min away
    expect(dueReminders({ bookings, nowIso: NOW })).toEqual([
      { bookingId: "bk_1", kind: "BOOKING_REMINDER_T1_DAY" },
      { bookingId: "bk_1", kind: "BOOKING_REMINDER_T1_HOUR" },
    ]);
  });

  it("is due for T1_HOUR right at the 1h boundary but not T1_DAY yet crossed twice", () => {
    const bookings = [{ bookingId: "bk_1", slotStartsAtIso: "2026-09-01T10:00:00.000Z" }]; // exactly 1h away
    expect(dueReminders({ bookings, nowIso: NOW })).toEqual([
      { bookingId: "bk_1", kind: "BOOKING_REMINDER_T1_DAY" },
      { bookingId: "bk_1", kind: "BOOKING_REMINDER_T1_HOUR" },
    ]);
  });

  it("handles several bookings independently", () => {
    const bookings = [
      { bookingId: "far", slotStartsAtIso: "2026-09-10T09:00:00.000Z" },
      { bookingId: "near", slotStartsAtIso: "2026-09-02T00:00:00.000Z" },
    ];
    expect(dueReminders({ bookings, nowIso: NOW })).toEqual([
      { bookingId: "near", kind: "BOOKING_REMINDER_T1_DAY" },
    ]);
  });

  it("returns an empty list for no bookings", () => {
    expect(dueReminders({ bookings: [], nowIso: NOW })).toEqual([]);
  });
});
