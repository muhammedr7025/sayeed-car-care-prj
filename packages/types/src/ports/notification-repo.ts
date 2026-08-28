/** Business events that fan out to customer notifications (NOTIF-1). MVP
 *  wires the first two; the rest are reserved for later transitions. */
export type NotificationEvent =
  | "BOOKING_CONFIRMED"
  | "SERVICE_COMPLETED"
  | "WORKER_EN_ROUTE"
  | "WORKER_ARRIVED"
  | "ADDITIONAL_WORK_REQUESTED";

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
