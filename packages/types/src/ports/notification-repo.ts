/** Business events that fan out to customer notifications (NOTIF-1, WA-1 —
 *  the full PRD §8.11 trigger set). Each is wired to its transition point by
 *  WA-2/WA-3/WA-6; the outbox's `(bookingId, event)` dedupe key is what makes
 *  every one of them safe to fire exactly once regardless of retries. */
export type NotificationEvent =
  | "BOOKING_CONFIRMED"
  | "BOOKING_REMINDER_T1_DAY"
  | "BOOKING_REMINDER_T1_HOUR"
  | "WORKER_EN_ROUTE"
  | "WORKER_ARRIVED"
  | "ADDITIONAL_WORK_REQUESTED"
  | "SERVICE_COMPLETED"
  | "INVOICE_READY"
  | "SUBSCRIPTION_RENEWAL"
  | "WIN_BACK";

export type NotificationChannel = "WHATSAPP" | "EMAIL" | "SMS" | "PUSH";

/** Idempotent outbox — `recordIfNew` returns `false` if this `(bookingId,
 *  event)` was already recorded (so the caller skips sending). */
export interface NotificationRepo {
  recordIfNew(input: {
    bookingId: string;
    event: NotificationEvent;
    channels: NotificationChannel[];
    payload: Record<string, unknown>;
  }): Promise<boolean>;
}
