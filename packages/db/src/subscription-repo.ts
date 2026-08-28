import type { SubscriptionRepo, Subscription, SubscriptionStatus } from "@sayyed/types";
import { ActiveSubscriptionExistsError } from "@sayyed/types";
import type { PrismaClient, Subscription as PrismaSubscription } from "@prisma/client";

function fromRow(row: PrismaSubscription): Subscription {
  return {
    id: row.id,
    customerId: row.customerId,
    planId: row.planId,
    status: row.status as SubscriptionStatus,
    currentPeriodEnd: row.currentPeriodEnd.toISOString(),
    creditsRemaining: row.creditsRemaining,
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
  };
}
