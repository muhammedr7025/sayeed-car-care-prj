import type { NotificationChannel, NotificationEvent } from "@sayyed/types";
import type { Context } from "./context";
import type { Repos } from "./repos";

/** MVP delivers on WhatsApp + email; SMS/push are reserved (NOTIF-1). */
const MVP_CHANNELS: NotificationChannel[] = ["WHATSAPP", "EMAIL"];

/**
 * Fires a customer notification for a state transition, exactly once
 * (NOTIF-1). The outbox de-duplicates on `(bookingId, event)`, so a
 * retried transition — or the same event reached from two code paths —
 * still sends a single message. A no-op when no sender is wired.
 */
export async function notify(
  ctx: { repos: Pick<Repos, "notification">; notificationSender: Context["notificationSender"] },
  event: NotificationEvent,
  bookingId: string,
  payload: Record<string, unknown> = {}
): Promise<void> {
  const isNew = await ctx.repos.notification.recordIfNew({
    bookingId,
    event,
    channels: MVP_CHANNELS,
    payload,
  });
  if (!isNew) return;
  await ctx.notificationSender?.send({ event, channels: MVP_CHANNELS, bookingId, payload });
}
