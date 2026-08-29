import type { PriceRuleRepo, PriceRule } from "@sayyed/types";
import type { PrismaClient, PriceRule as PrismaPriceRule } from "@prisma/client";

function fromRow(row: PrismaPriceRule): PriceRule {
  const base = { id: row.id, active: row.active };
  switch (row.kind) {
    case "ZONE_SURCHARGE":
      return { ...base, kind: "ZONE_SURCHARGE", zoneId: row.zoneId ?? "", amountPaise: row.amountPaise ?? 0 };
    case "PEAK_SLOT_SURCHARGE":
      return {
        ...base,
        kind: "PEAK_SLOT_SURCHARGE",
        amountPaise: row.amountPaise ?? 0,
        appliesFrom: (row.appliesFrom ?? new Date()).toISOString(),
        appliesTo: (row.appliesTo ?? new Date()).toISOString(),
      };
    case "PROMO":
      return {
        ...base,
        kind: "PROMO",
        code: row.code ?? "",
        ...(row.percentOff != null ? { percentOff: row.percentOff } : {}),
        ...(row.amountOffPaise != null ? { amountOffPaise: row.amountOffPaise } : {}),
        expiresAt: (row.expiresAt ?? new Date()).toISOString(),
        ...(row.maxRedemptions != null ? { maxRedemptions: row.maxRedemptions } : {}),
      };
    case "REFERRAL_CREDIT":
      return { ...base, kind: "REFERRAL_CREDIT", amountPaise: row.amountPaise ?? 0 };
    case "SUBSCRIPTION_DISCOUNT":
      return { ...base, kind: "SUBSCRIPTION_DISCOUNT", planId: row.planId ?? "", percentOff: row.percentOff ?? 0 };
    case "DEMAND_SURGE_TOGGLE":
      return { ...base, kind: "DEMAND_SURGE_TOGGLE", zoneId: row.zoneId ?? "" };
  }
}

/** `PriceRuleRepo` backed by the single-table `PriceRule` model (ADM-2). */
export function createPrismaPriceRuleRepo(prisma: PrismaClient): PriceRuleRepo {
  return {
    async list() {
      const rows = await prisma.priceRule.findMany({ orderBy: { createdAt: "desc" } });
      return rows.map(fromRow);
    },
    async create(rule) {
      const { id: _id, ...data } = rule as PriceRule & { id?: string };
      const row = await prisma.priceRule.create({
        data: {
          ...(data as Record<string, unknown>),
          ...("appliesFrom" in data && data.appliesFrom ? { appliesFrom: new Date(data.appliesFrom as string) } : {}),
          ...("appliesTo" in data && data.appliesTo ? { appliesTo: new Date(data.appliesTo as string) } : {}),
          ...("expiresAt" in data && data.expiresAt ? { expiresAt: new Date(data.expiresAt as string) } : {}),
        } as never,
      });
      return fromRow(row);
    },
    async update(id, patch) {
      const row = await prisma.priceRule.update({ where: { id }, data: patch as never });
      return fromRow(row);
    },
  };
}
