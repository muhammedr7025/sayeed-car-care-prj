import type { SubscriptionRepo, Subscription, SubscriptionStatus } from "@sayyed/types";
import { ActiveSubscriptionExistsError, NoCreditsRemainingError } from "@sayyed/types";
import type { PrismaClient, Subscription as PrismaSubscription } from "@prisma/client";

function fromRow(row: PrismaSubscription): Subscription {
  return {
    id: row.id,
    customerId: row.customerId,
    planId: row.planId,
    status: row.status as SubscriptionStatus,
    currentPeriodEnd: row.currentPeriodEnd.toISOString(),
    creditsRemaining: row.creditsRemaining,
    pausedAt: row.pausedAt ? row.pausedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `SubscriptionRepo` backed by the `Subscription` table (SUB-2). "One
 *  active subscription per customer" is enforced here, not by a DB
 *  constraint — Postgres partial unique indexes aren't portably expressible
 *  in the Prisma schema DSL, so this reads-then-writes like `WalletRepo`'s
 *  debit check, with the same documented race-condition caveat. */
export function createPrismaSubscriptionRepo(prisma: PrismaClient): SubscriptionRepo {
  return {
    async getActiveForCustomer(customerId) {
      const row = await prisma.subscription.findFirst({ where: { customerId, status: "ACTIVE" } });
      return row ? fromRow(row) : null;
    },
    async getCurrentForCustomer(customerId) {
      const row = await prisma.subscription.findFirst({
        where: { customerId, status: { in: ["ACTIVE", "PAUSED"] } },
      });
      return row ? fromRow(row) : null;
    },
    async getById(id) {
      const row = await prisma.subscription.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async create(input) {
      const existing = await prisma.subscription.findFirst({
        where: { customerId: input.customerId, status: "ACTIVE" },
      });
      if (existing) throw new ActiveSubscriptionExistsError(input.customerId);

      return fromRow(
        await prisma.subscription.create({
          data: {
            customerId: input.customerId,
            planId: input.planId,
            status: "ACTIVE",
            currentPeriodEnd: new Date(input.currentPeriodEnd),
            creditsRemaining: input.creditsRemaining,
          },
        }),
      );
    },
    async patch(id, patch) {
      return fromRow(
        await prisma.subscription.update({
          where: { id },
          data: {
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.currentPeriodEnd !== undefined ? { currentPeriodEnd: new Date(patch.currentPeriodEnd) } : {}),
            ...(patch.creditsRemaining !== undefined ? { creditsRemaining: patch.creditsRemaining } : {}),
            ...(patch.pausedAt !== undefined ? { pausedAt: patch.pausedAt ? new Date(patch.pausedAt) : null } : {}),
            ...(patch.planId !== undefined ? { planId: patch.planId } : {}),
          },
        }),
      );
    },
    async redeemCredit(id) {
      return prisma.$transaction(async (tx) => {
        const sub = await tx.subscription.findUnique({ where: { id } });
        if (!sub) throw new Error(`subscription ${id} not found`);
        if (sub.creditsRemaining <= 0) throw new NoCreditsRemainingError(id);
        return fromRow(
          await tx.subscription.update({ where: { id }, data: { creditsRemaining: { decrement: 1 } } }),
        );
      });
    },
  };
}
