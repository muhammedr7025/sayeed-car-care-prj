/** Idempotency store for payment webhooks (PRD §8.4 — replays must not double-confirm). */
export interface ProcessedEventStore {
  hasProcessed(eventId: string): Promise<boolean>;
  markProcessed(eventId: string): Promise<void>;
}
