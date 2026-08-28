import type { ReferralRepo, ReferralCode, ReferralRedemption } from "@sayyed/types";
import type {
  PrismaClient,
  ReferralCode as PrismaReferralCode,
  ReferralRedemption as PrismaReferralRedemption,
} from "@prisma/client";
import { Prisma } from "@prisma/client";

function codeFromRow(row: PrismaReferralCode): ReferralCode {
  return {
    id: row.id,
    customerId: row.customerId,
    code: row.code,
    createdAt: row.createdAt.toISOString(),
  };
}

function redemptionFromRow(row: PrismaReferralRedemption): ReferralRedemption {
  return {
    id: row.id,
    codeId: row.codeId,
    referrerCustomerId: row.referrerCustomerId,
    referredCustomerId: row.referredCustomerId,
    referrerCreditPaise: row.referrerCreditPaise,
    referredCreditPaise: row.referredCreditPaise,
    createdAt: row.createdAt.toISOString(),
  };
}

const MAX_CODE_ATTEMPTS = 10;

/** `ReferralRepo` backed by `ReferralCode`/`ReferralRedemption` (REF-1/2). A
 *  code collision (rare, at the generator's own alphabet size) retries with a
 *  freshly generated code rather than failing the request. */
export function createPrismaReferralRepo(prisma: PrismaClient): ReferralRepo {
  return {
    async getOrCreateForCustomer(customerId, generateCode) {
      const existing = await prisma.referralCode.findUnique({ where: { customerId } });
      if (existing) return codeFromRow(existing);

      for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
        try {
          const created = await prisma.referralCode.create({
            data: { customerId, code: generateCode() },
          });
          return codeFromRow(created);
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
          throw err;
        }
      }
      throw new Error(`could not generate a unique referral code after ${MAX_CODE_ATTEMPTS} attempts`);
    },
    async findByCode(code) {
      const row = await prisma.referralCode.findUnique({ where: { code } });
      return row ? codeFromRow(row) : null;
    },
    async hasRedeemed(customerId) {
      const row = await prisma.referralRedemption.findUnique({ where: { referredCustomerId: customerId } });
      return row != null;
    },
    async recordRedemption(input) {
      try {
        return redemptionFromRow(await prisma.referralRedemption.create({ data: input }));
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          throw new Error(`${input.referredCustomerId} has already redeemed a referral code`);
        }
        throw err;
      }
    },
    async redemptionsForReferrer(customerId) {
      const rows = await prisma.referralRedemption.findMany({
        where: { referrerCustomerId: customerId },
        orderBy: { createdAt: "asc" },
      });
      return rows.map(redemptionFromRow);
    },
  };
}
