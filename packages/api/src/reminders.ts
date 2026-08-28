export interface ReminderCandidate {
  bookingId: string;
  slotStartsAtIso: string;
}

export type ReminderKind = "BOOKING_REMINDER_T1_DAY" | "BOOKING_REMINDER_T1_HOUR";

export interface DueReminder {
  bookingId: string;
  kind: ReminderKind;
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Which reminders are due right now for a set of upcoming bookings (WA-4).
 * The caller is expected to pass only actionable bookings (e.g. CONFIRMED /
 * WORKER_ASSIGNED) — this doesn't filter by status. "Due" means the slot is
 * within the reminder's window and hasn't already happened; a booking well
 * inside the 1h window is due for *both* T1_DAY and T1_HOUR (it may never
 * have crossed the 24h mark while this cron was watching, e.g. a short-lead
 * booking). Firing this on every cron tick until the slot passes is by
 * design — the notification outbox's own `(bookingId, event)` dedupe key is
 * what makes each one actually send exactly once, not this function.
 */
export function dueReminders(input: { bookings: readonly ReminderCandidate[]; nowIso: string }): DueReminder[] {
  const now = Date.parse(input.nowIso);
  const due: DueReminder[] = [];

  for (const booking of input.bookings) {
    const hoursUntil = (Date.parse(booking.slotStartsAtIso) - now) / HOUR_MS;
    if (hoursUntil <= 0) continue;
    if (hoursUntil <= 24) due.push({ bookingId: booking.bookingId, kind: "BOOKING_REMINDER_T1_DAY" });
    if (hoursUntil <= 1) due.push({ bookingId: booking.bookingId, kind: "BOOKING_REMINDER_T1_HOUR" });
  }

  return due;
}
