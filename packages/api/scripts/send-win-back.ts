// WA-6 — win-back cron entrypoint. Wire to a scheduler running daily
// (INF2-2 supplies the real WhatsApp send; this stub logs).
// pnpm --filter @sayyed/api win-back:send
import { prisma, createPrismaNotificationRepo } from "@sayyed/db";
import { WIN_BACK_THRESHOLD_DAYS } from "@sayyed/types";
import { dueForWinBack } from "../src/win-back";
import { notify } from "../src/notify";

async function main() {
  const nowIso = new Date().toISOString();

  const customers = await prisma.user.findMany({
    where: { role: "customer" },
    select: {
      id: true,
      bookings: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
  });

  const due = dueForWinBack({
    customers: customers.map((c) => ({
      customerId: c.id,
      lastBookingAtIso: c.bookings[0] ? c.bookings[0].createdAt.toISOString() : null,
    })),
    nowIso,
    thresholdDays: WIN_BACK_THRESHOLD_DAYS,
  });

  const notification = createPrismaNotificationRepo(prisma);
  const notificationSender = {
    send: ({ event, channels, bookingId }: { event: string; channels: string[]; bookingId: string }) => {
      console.info(`[win-back] ${event} for ${bookingId} via ${channels.join("+")} — wire the Notification Engine (INF-6)`);
    },
  };

  // WA-6 — no booking exists for a win-back message, so `customerId:periodKey`
  // doubles as the outbox's subject key; it's the same key every day within
  // the month (idempotent per period) and a new one next month if they're
  // still inactive.
  for (const winBack of due) {
    await notify(
      { repos: { notification }, notificationSender },
      "WIN_BACK",
      `${winBack.customerId}:${winBack.periodKey}`,
      { customerId: winBack.customerId },
    );
  }

  console.info(`[win-back] ${nowIso} candidates=${customers.length} due=${due.length}`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("[win-back] failed", err);
  await prisma.$disconnect();
  process.exit(1);
});
