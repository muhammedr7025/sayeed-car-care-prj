import type { ProcessedEventStore } from "@sayyed/types";

export interface ProcessWebhookOnceInput {
  /** The `x-razorpay-event-id` header — stable across Razorpay's retries. */
  eventId: string;
  store: ProcessedEventStore;
  handler: () => Promise<void> | void;
}

/**
 * Runs `handler` exactly once per `eventId` (PRD §8.4 — a replayed
 * `payment.captured` must not double-confirm). If the handler throws, the event
 * is NOT marked processed, so Razorpay's retry can succeed later.
 */
export async function processWebhookOnce(
  input: ProcessWebhookOnceInput
): Promise<{ processed: boolean }> {
  if (await input.store.hasProcessed(input.eventId)) {
    return { processed: false };
  }
  await input.handler();
  await input.store.markProcessed(input.eventId);
  return { processed: true };
}

/** In-memory `ProcessedEventStore` for tests and local dev. */
export function createInMemoryProcessedEventStore(): ProcessedEventStore {
  const seen = new Set<string>();
  return {
    async hasProcessed(eventId) {
      return seen.has(eventId);
    },
    async markProcessed(eventId) {
      seen.add(eventId);
    },
  };
}
