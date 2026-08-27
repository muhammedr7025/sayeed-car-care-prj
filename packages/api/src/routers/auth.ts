import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { requestOtp, verifyOtp, OtpError, issueVerifiedPhoneToken } from "@sayyed/auth";
import { PhoneE164Schema } from "@sayyed/types";
import { router, publicProcedure } from "../trpc";

/** Map an `OtpError` to the right tRPC status; rethrow anything else. */
function mapOtpError(err: unknown): never {
  if (err instanceof OtpError) {
    throw new TRPCError({
      code: err.code === "RATE_LIMITED" ? "TOO_MANY_REQUESTS" : "BAD_REQUEST",
      message: `${err.code}: ${err.message}`,
      cause: err,
    });
  }
  throw err;
}

export const authRouter = router({
  /**
   * Phone-OTP request (PRD §8.1). The code is delivered out-of-band; only the
   * challenge id and expiry come back to the client — never the code.
   */
  requestOtp: publicProcedure
    .input(z.object({ phone: PhoneE164Schema }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.otp) {
        throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "OTP services not configured" });
      }
      const result = await requestOtp({
        phone: input.phone,
        nowMs: ctx.otp.now(),
        store: ctx.otp.store,
        config: ctx.otp.config,
      }).catch(mapOtpError);

      await ctx.otp.sendCode(input.phone, result.code);
      return { challengeId: result.challengeId, expiresAtMs: result.expiresAtMs };
    }),

  /**
   * Phone-OTP verification (AUTH-3). On success the code is consumed — it
   * can't be checked again — so this also mints a short-lived, server-signed
   * `verifiedToken` proving the phone just verified. The portal's Auth.js
   * Credentials provider trusts *that* token (not the OTP code again) to
   * issue the session.
   */
  verifyOtp: publicProcedure
    .input(
      z.object({
        challengeId: z.string().min(1),
        code: z.string().regex(/^\d{4,8}$/),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!ctx.otp) {
        throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "OTP services not configured" });
      }
      const { phone } = await verifyOtp({
        challengeId: input.challengeId,
        code: input.code,
        nowMs: ctx.otp.now(),
        store: ctx.otp.store,
        config: ctx.otp.config,
      }).catch(mapOtpError);

      if (!ctx.otp.authSecret) {
        return { phone, verified: true as const };
      }
      const verifiedToken = issueVerifiedPhoneToken(phone, {
        secret: ctx.otp.authSecret,
        nowMs: ctx.otp.now(),
      });
      return { phone, verified: true as const, verifiedToken };
    }),
});
