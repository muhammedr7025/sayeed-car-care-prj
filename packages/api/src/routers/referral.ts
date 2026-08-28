import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { REFERRAL_CREDIT_PAISE } from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { generateReferralCode } from "../referral-code";

export const referralRouter = router({
  /** The caller's own code — generated on first request, stable after
   *  (REF-1). */
  myCode: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    const record = await ctx.repos.referral.getOrCreateForCustomer(ctx.principal.userId, generateReferralCode);
    return { code: record.code };
  }),

  /** Everyone the caller has successfully referred, and what they earned. */
  myRedemptions: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.referral.redemptionsForReferrer(ctx.principal.userId);
  }),

  /**
   * Redeems a referral code (REF-2). Self-referral is rejected outright —
   * the explicit fraud guard this ticket calls out — and an account may be
   * the *referred* party at most once ever, regardless of which code it
   * tries. Credits both parties' wallets (WAL-3).
   */
  redeem: protectedProcedure
    .input(z.object({ code: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const normalized = input.code.trim().toUpperCase();
      const referredCustomerId = ctx.principal.userId;

      const record = await ctx.repos.referral.findByCode(normalized);
      if (!record) throw new TRPCError({ code: "NOT_FOUND", message: "unknown referral code" });

      if (record.customerId === referredCustomerId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "you cannot redeem your own referral code" });
      }

      if (await ctx.repos.referral.hasRedeemed(referredCustomerId)) {
        throw new TRPCError({ code: "CONFLICT", message: "this account has already redeemed a referral code" });
      }

      const redemption = await ctx.repos.referral.recordRedemption({
        codeId: record.id,
        referrerCustomerId: record.customerId,
        referredCustomerId,
        referrerCreditPaise: REFERRAL_CREDIT_PAISE,
        referredCreditPaise: REFERRAL_CREDIT_PAISE,
      });

      // The redemption row and the two wallet credits aren't one atomic
      // transaction — `referral` and `wallet` are separate repos with no
      // cross-repo transaction primitive in this codebase. The redemption
      // itself is the source of truth (and the fraud guard above prevents a
      // retry from double-crediting); a crash between here and the second
      // credit is a real, currently-undetected gap — a reconciliation job
      // comparing redemptions to ledger entries would close it.
      await ctx.repos.wallet.credit({
        customerId: record.customerId,
        amountPaise: REFERRAL_CREDIT_PAISE,
        reason: "REFERRAL_CREDIT",
        refId: redemption.id,
      });
      await ctx.repos.wallet.credit({
        customerId: referredCustomerId,
        amountPaise: REFERRAL_CREDIT_PAISE,
        reason: "REFERRAL_CREDIT",
        refId: redemption.id,
      });

      return redemption;
    }),
});
