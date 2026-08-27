/**
 * Slot-availability / capacity logic for the Booking Engine
 * (PRD §8.3, §10.2, §12; build prompt Phase 0 step 4).
 *
 * Pure and stateless — the caller resolves the numbers from the DB and passes
 * them in. Double-booking is rejected here (the data layer), not only in the UI.
 */

export interface SlotRequest {
  zoneId: string;
  /** ISO 8601 start of the requested slot. */
  startsAt: string;
  /** Minutes; from the service catalog item's declared duration. */
  durationMinutes: number;
}

export interface SlotAvailabilityContext {
  /** Serviceable zone ids currently active. */
  activeZoneIds: readonly string[];
  /** Worker-slots already taken in the target zone that overlap the request. */
  overlappingAssignments: number;
  /** Total worker capacity in the target zone for the requested slot. */
  zoneSlotCapacity: number;
  /** True if the specific worker being considered already has an overlapping job. */
  workerDoubleBooked: boolean;
  /** Minutes between "now" and slot start. */
  leadTimeMinutes: number;
  /** Minimum notice the Admin has configured (PRD §6). */
  minLeadTimeMinutes: number;
  /** True if the slot falls in an Admin-configured peak / high-demand window. */
  isPeakWindow?: boolean;
}

export type SlotUnavailableReason =
  | "ZONE_INACTIVE"
  | "INSUFFICIENT_LEAD_TIME"
  | "ZONE_AT_CAPACITY"
  | "WORKER_DOUBLE_BOOKED";

export type SlotAvailabilityResult =
  | { bookable: true; peakSlot: boolean }
  | { bookable: false; peakSlot: boolean; reason: SlotUnavailableReason };

export class SlotUnavailableError extends Error {
  constructor(
    message: string,
    readonly reason: SlotUnavailableReason
  ) {
    super(message);
    this.name = "SlotUnavailableError";
  }
}

/**
 * Non-throwing check — returns why a slot is unbookable so the Customer Portal
 * can explain it. Checks run in order: zone → lead time → capacity → worker.
 * `peakSlot` (feeds the Pricing Engine's peak surcharge) is reported either way.
 */
export function checkSlotAvailability(
  slot: SlotRequest,
  ctx: SlotAvailabilityContext
): SlotAvailabilityResult {
  const peakSlot = ctx.isPeakWindow === true;

  if (!ctx.activeZoneIds.includes(slot.zoneId)) {
    return { bookable: false, peakSlot, reason: "ZONE_INACTIVE" };
  }
  if (ctx.leadTimeMinutes < ctx.minLeadTimeMinutes) {
    return { bookable: false, peakSlot, reason: "INSUFFICIENT_LEAD_TIME" };
  }
  if (ctx.overlappingAssignments >= ctx.zoneSlotCapacity) {
    return { bookable: false, peakSlot, reason: "ZONE_AT_CAPACITY" };
  }
  if (ctx.workerDoubleBooked) {
    return { bookable: false, peakSlot, reason: "WORKER_DOUBLE_BOOKED" };
  }
  return { bookable: true, peakSlot };
}

/** Throwing wrapper for the booking mutation path. */
export function assertSlotBookable(slot: SlotRequest, ctx: SlotAvailabilityContext): void {
  const result = checkSlotAvailability(slot, ctx);
  if (!result.bookable) {
    throw new SlotUnavailableError(`slot not bookable: ${result.reason}`, result.reason);
  }
}

// ---------------------------------------------------------------------------
// Day-slot generation (SLOT-1) — pure, deterministic.
// ---------------------------------------------------------------------------

export interface DaySchedulingConfig {
  /** Local business-hours start, "HH:MM". */
  dayStart: string;
  /** Local business-hours end, "HH:MM". A slot must finish by this time. */
  dayEnd: string;
  /** Minutes between consecutive slot start times. */
  slotStepMinutes: number;
  /** Local UTC offset in minutes (IST = +330). */
  utcOffsetMinutes: number;
  /** Local-time windows in which a peak-slot surcharge applies. */
  peakWindows: readonly { from: string; to: string }[];
}

export interface CandidateSlot {
  /** ISO 8601 with the configured offset, e.g. "2026-09-01T09:00:00+05:30". */
  startsAt: string;
  endsAt: string;
  peakSlot: boolean;
}

function parseHm(hm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hm);
  const hours = match ? Number(match[1]) : NaN;
  const minutes = match ? Number(match[2]) : NaN;
  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours > 23 || minutes > 59) {
    throw new RangeError(`invalid HH:MM time: ${hm}`);
  }
  return hours * 60 + minutes;
}

function toHm(minutesOfDay: number): string {
  const hours = Math.floor(minutesOfDay / 60);
  const minutes = minutesOfDay % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Minutes → "+05:30" / "-08:00" / "+00:00". */
export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

function overlapsAnyWindow(
  startMinutes: number,
  endMinutes: number,
  windows: readonly { from: string; to: string }[]
): boolean {
  return windows.some((window) => {
    const windowStart = parseHm(window.from);
    const windowEnd = parseHm(window.to);
    return startMinutes < windowEnd && endMinutes > windowStart;
  });
}

/**
 * Candidate slots for one local calendar day: start times from `dayStart`,
 * stepped by `slotStepMinutes`, that finish by `dayEnd`. Each is flagged
 * `peakSlot` if it overlaps a configured peak window. Capacity / lead-time /
 * zone checks are applied per-slot by the caller via `checkSlotAvailability`.
 */
export function generateDaySlots(
  config: DaySchedulingConfig,
  date: string,
  durationMinutes: number
): CandidateSlot[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new RangeError(`invalid date (expected YYYY-MM-DD): ${date}`);
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
    throw new RangeError("durationMinutes must be a positive integer");
  }

  const dayStart = parseHm(config.dayStart);
  const dayEnd = parseHm(config.dayEnd);
  const offset = formatUtcOffset(config.utcOffsetMinutes);
  const slots: CandidateSlot[] = [];

  for (let start = dayStart; start + durationMinutes <= dayEnd; start += config.slotStepMinutes) {
    const end = start + durationMinutes;
    slots.push({
      startsAt: `${date}T${toHm(start)}:00${offset}`,
      endsAt: `${date}T${toHm(end)}:00${offset}`,
      peakSlot: overlapsAnyWindow(start, end, config.peakWindows),
    });
  }

  return slots;
}
