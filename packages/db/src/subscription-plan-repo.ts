import type { SubscriptionPlanRepo, SubscriptionPlan, SubscriptionCadence } from "@sayyed/types";
import type { PrismaClient, SubscriptionPlan as PrismaSubscriptionPlan } from "@prisma/client";

function fromRow(row: PrismaSubscriptionPlan): SubscriptionPlan {
  return {
    id: row.id,
    name: row.name,
    cadence: row.cadence as SubscriptionCadence,
    includedCredits: row.includedCredits,
    pricePaise: row.pricePaise,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `SubscriptionPlanRepo` backed by the `SubscriptionPlan` table (SUB-1). */
export function createPrismaSubscriptionPlanRepo(prisma: PrismaClient): SubscriptionPlanRepo {
  return {
    async listActive() {
      const rows = await prisma.subscriptionPlan.findMany({ where: { active: true }, orderBy: { name: "asc" } });
      return rows.map(fromRow);
    },
    async listAll() {
      const rows = await prisma.subscriptionPlan.findMany({ orderBy: { name: "asc" } });
      return rows.map(fromRow);
    },
    async getById(id) {
      const row = await prisma.subscriptionPlan.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async create(plan) {
      return fromRow(await prisma.subscriptionPlan.create({ data: plan }));
    },
    async update(id, patch) {
      return fromRow(await prisma.subscriptionPlan.update({ where: { id }, data: patch }));
    },
  };
}
