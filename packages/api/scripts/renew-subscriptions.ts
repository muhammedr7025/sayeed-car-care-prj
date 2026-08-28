// SUB-6 — subscription auto-renewal cron entrypoint. Wire to a scheduler
// running once a day (INF2-3 supplies the real Razorpay Subscriptions charge;
// this stub logs and always succeeds, same convention as `notificationSender`
// and `invoiceDelivery`'s dev implementations).
// pnpm --filter @sayyed/api renewals:run
import { prisma } from "@sayyed/db";
import { dueForRenewal } from "../src/subscription-renewal";
import type { SubscriptionPaymentPort } from "../src/context";

const subscriptionPayments: SubscriptionPaymentPort = {
  setupMandate: async () => ({ mandateId: "dev-mandate" }),
  charge: ({ customerId, amountPaise }) => {
    console.info(`[renew] charging customer ${customerId} for ${amountPaise}p — wire Razorpay Subscriptions (INF2-3)`);
    return Promise.resolve({ chargeId: "dev-charge" });
  },
};

/** Adds `months` calendar months to a Date (mirrors `addMonthsToIso` in the router). */
function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

async function main() {
  const nowIso = new Date().toISOString();

  const candidates = await prisma.subscription.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, status: true, customerId: true, planId: true, currentPeriodEnd: true },
  });

  const due = dueForRenewal({
    subscriptions: candidates.map((s) => ({
      id: s.id,
      status: s.status,
      currentPeriodEndIso: s.currentPeriodEnd.toISOString(),
    })),
    nowIso,
  });

  let renewed = 0;
  let failed = 0;

  for (const subscriptionId of due) {
    const sub = candidates.find((c) => c.id === subscriptionId);
    if (!sub) continue;

    const plan = await prisma.subscriptionPlan.findUnique({ where: { id: sub.planId } });
    if (!plan) {
      console.error(`[renew] subscription ${sub.id} references an unknown plan ${sub.planId} — skipping`);
      failed++;
      continue;
    }

    try {
      await subscriptionPayments.charge({ customerId: sub.customerId, planId: plan.id, amountPaise: plan.pricePaise });
    } catch (err) {
      // A failed charge must not silently renew — leave currentPeriodEnd
      // and creditsRemaining untouched so the next run retries this one.
      console.error(`[renew] charge failed for subscription ${sub.id}`, err);
      failed++;
      continue;
    }

    const months = plan.cadence === "QUARTERLY" ? 3 : 1;
    await prisma.subscription.update({
      where: { id: sub.id },
      data: {
        currentPeriodEnd: addMonths(sub.currentPeriodEnd, months),
        creditsRemaining: plan.includedCredits,
      },
    });
    renewed++;
  }

  console.info(`[renew] ${nowIso} candidates=${candidates.length} due=${due.length} renewed=${renewed} failed=${failed}`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("[renew] failed", err);
  await prisma.$disconnect();
  process.exit(1);
});
