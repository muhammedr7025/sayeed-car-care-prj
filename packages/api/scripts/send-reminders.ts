// WA-4 — booking-reminder cron entrypoint. Wire to a scheduler running every
// N minutes (INF-6 supplies the real WhatsApp send; this stub logs).
// pnpm --filter @sayyed/api reminders:send
import { prisma, createPrismaNotificationRepo } from "@sayyed/db";
import { dueReminders } from "../src/reminders";
import { notify } from "../src/notify";

async function main() {
  const nowIso = new Date().toISOString();

  const candidates = await prisma.booking.findMany({
    where: { status: { in: ["CONFIRMED", "WORKER_ASSIGNED"] }, slotStartsAt: { gt: new Date() } },
    select: { id: true, slotStartsAt: true },
  });

  const due = dueReminders({
    bookings: candidates.map((b) => ({ bookingId: b.id, slotStartsAtIso: b.slotStartsAt.toISOString() })),
    nowIso,
  });

  const notification = createPrismaNotificationRepo(prisma);
  const notificationSender = {
    send: ({ event, channels, bookingId }: { event: string; channels: string[]; bookingId: string }) => {
      console.info(
        `[reminders] ${event} for booking ${bookingId} via ${channels.join("+")} — wire the Notification Engine (INF-6)`
      );
    },
  };

  for (const reminder of due) {
    await notify({ repos: { notification }, notificationSender }, reminder.kind, reminder.bookingId);
  }

  console.info(`[reminders] ${nowIso} candidates=${candidates.length} due=${due.length}`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("[reminders] failed", err);
  await prisma.$disconnect();
  process.exit(1);
});
