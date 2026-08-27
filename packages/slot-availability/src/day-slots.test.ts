import { describe, it, expect } from "vitest";
import {
  generateDaySlots,
  formatUtcOffset,
  type DaySchedulingConfig,
} from "./slot-availability";

const config = (over: Partial<DaySchedulingConfig> = {}): DaySchedulingConfig => ({
  dayStart: "09:00",
  dayEnd: "12:00",
  slotStepMinutes: 60,
  utcOffsetMinutes: 330,
  peakWindows: [{ from: "11:00", to: "13:00" }],
  ...over,
});

describe("formatUtcOffset", () => {
  it("formats positive, negative and zero offsets", () => {
    expect(formatUtcOffset(330)).toBe("+05:30");
    expect(formatUtcOffset(-480)).toBe("-08:00");
    expect(formatUtcOffset(0)).toBe("+00:00");
  });
});

describe("generateDaySlots", () => {
  it("steps start times across business hours and stops when a slot would overrun dayEnd", () => {
    const slots = generateDaySlots(config(), "2026-09-01", 90);
    expect(slots.map((s) => s.startsAt)).toEqual([
      "2026-09-01T09:00:00+05:30",
      "2026-09-01T10:00:00+05:30",
    ]);
    expect(slots[0]?.endsAt).toBe("2026-09-01T10:30:00+05:30");
  });

  it("respects the slot step", () => {
    const slots = generateDaySlots(config({ slotStepMinutes: 30 }), "2026-09-01", 60);
    expect(slots.map((s) => s.startsAt.slice(11, 16))).toEqual([
      "09:00",
      "09:30",
      "10:00",
      "10:30",
      "11:00",
    ]);
  });

  it("flags a slot that overlaps a peak window", () => {
    const slots = generateDaySlots(config(), "2026-09-01", 90);
    expect(slots.find((s) => s.startsAt.includes("09:00"))?.peakSlot).toBe(false);
    expect(slots.find((s) => s.startsAt.includes("10:00"))?.peakSlot).toBe(true); // 10:00–11:30 ∩ 11:00–13:00
  });

  it("carries the configured UTC offset", () => {
    const slots = generateDaySlots(config({ utcOffsetMinutes: -300 }), "2026-09-01", 60);
    expect(slots[0]?.startsAt).toBe("2026-09-01T09:00:00-05:00");
  });

  it("returns nothing when the service cannot fit in the day", () => {
    expect(generateDaySlots(config(), "2026-09-01", 240)).toEqual([]);
  });

  it("rejects a malformed date or non-positive duration", () => {
    expect(() => generateDaySlots(config(), "01-09-2026", 60)).toThrow(RangeError);
    expect(() => generateDaySlots(config(), "2026-09-01", 0)).toThrow(RangeError);
  });

  it("rejects a malformed HH:MM in the config", () => {
    expect(() => generateDaySlots(config({ dayStart: "9:00" }), "2026-09-01", 60)).toThrow(RangeError);
    expect(() => generateDaySlots(config({ dayEnd: "25:00" }), "2026-09-01", 60)).toThrow(RangeError);
  });
});
