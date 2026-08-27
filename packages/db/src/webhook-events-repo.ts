import type { ProcessedEventStore } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `ProcessedEventStore` backed by `ProcessedWebhookEvent` (PRD §8.4). */
export function createPrismaProcessedEventStore(prisma: PrismaClient): ProcessedEventStore {
  return {
    async hasProcessed(eventId) {
      const row = await prisma.processedWebhookEvent.findUnique({ where: { id: eventId } });
      return row != null;
    },
    async markProcessed(eventId) {
      await prisma.processedWebhookEvent.upsert({
        where: { id: eventId },
        create: { id: eventId },
        update: {},
      });
    },
  };
}
