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
