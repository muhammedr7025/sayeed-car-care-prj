import type { PromoRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `PromoRepo` backed by the `PriceRule` table's `PROMO`-kind rows (PRICE-1).
 *  Redemption-count limits (`maxRedemptions`) are a later enhancement. */
export function createPrismaPromoRepo(prisma: PrismaClient): PromoRepo {
  return {
    async findActiveByCode(code, nowMs) {
      const row = await prisma.priceRule.findFirst({
        where: {
          kind: "PROMO",
          code: { equals: code, mode: "insensitive" },
          active: true,
          expiresAt: { gt: new Date(nowMs) },
        },
      });
      if (!row || !row.code) return null;
      return {
        code: row.code,
        ...(row.percentOff != null ? { percentOff: row.percentOff } : {}),
        ...(row.amountOffPaise != null ? { amountOffPaise: row.amountOffPaise } : {}),
      };
    },
  };
}
