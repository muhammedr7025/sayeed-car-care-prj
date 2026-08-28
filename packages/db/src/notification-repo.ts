import type { NotificationRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";

/** `NotificationRepo` backed by the `NotificationOutbox` table (NOTIF-1).
 *  The `@@unique` on `dedupeKey` is the idempotency guarantee — a
 *  concurrent double-trigger races on the insert and the loser catches
 *  P2002 and reports "already sent". */
export function createPrismaNotificationRepo(prisma: PrismaClient): NotificationRepo {
  return {
    async recordIfNew({ bookingId, event, channels, payload }) {
      const dedupeKey = `${bookingId}:${event}`;
      try {
        await prisma.notificationOutbox.create({
          data: { dedupeKey, event, channels, payload: payload as unknown as object },
        });
        return true;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          return false;
        }
        throw err;
      }
    },
  };
}
