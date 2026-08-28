import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PaiseSchema } from "../primitives";

/** One customer's referral code (REF-1) — generated on first request, stable
 *  thereafter. */
export const ReferralCodeSchema = z.object({
  id: IdSchema,
  customerId: IdSchema,
  code: z.string().min(1),
  createdAt: IsoDateTimeSchema,
});
export type ReferralCode = z.infer<typeof ReferralCodeSchema>;

/** One successful redemption (REF-2) — both parties' credit amounts are
 *  recorded on the row itself, not re-derived later. */
export const ReferralRedemptionSchema = z.object({
  id: IdSchema,
  codeId: IdSchema,
  referrerCustomerId: IdSchema,
  referredCustomerId: IdSchema,
  referrerCreditPaise: PaiseSchema,
  referredCreditPaise: PaiseSchema,
  createdAt: IsoDateTimeSchema,
});
export type ReferralRedemption = z.infer<typeof ReferralRedemptionSchema>;
