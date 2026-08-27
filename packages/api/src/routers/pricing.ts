import { z } from "zod";
import { calculatePrice } from "@sayyed/pricing-engine";
import { VehicleSegmentSchema, bySegment } from "@sayyed/types";
import { router, publicProcedure } from "../trpc";

const paise = z.number().int().nonnegative();

/**
 * Boundary validation for the Pricing Engine. The engine itself stays pure;
 * this is where an over-the-wire request is checked before it reaches it.
 * `pricing.quote` is the ONLY way a client obtains a price (non-negotiable #3).
 */
const pricingRequestSchema = z.object({
  service: z.object({
    id: z.string(),
    name: z.string(),
    basePriceBySegment: bySegment(paise),
  }),
  segment: VehicleSegmentSchema,
  addOns: z.array(z.object({ id: z.string(), name: z.string(), pricePaise: paise })).optional(),
  surcharges: z
    .array(
      z.discriminatedUnion("code", [
        z.object({ code: z.literal("ZONE_OUT_OF_AREA"), amountPaise: paise, label: z.string().optional() }),
        z.object({ code: z.literal("PEAK_SLOT"), amountPaise: paise, label: z.string().optional() }),
      ])
    )
    .optional(),
  discounts: z
    .array(
      z.discriminatedUnion("code", [
        z.object({
          code: z.literal("PROMO"),
          promoCode: z.string(),
          percentOff: z.number().optional(),
          amountOffPaise: paise.optional(),
          label: z.string().optional(),
        }),
        z.object({
          code: z.literal("SUBSCRIPTION"),
          planId: z.string(),
          percentOff: z.number(),
          label: z.string().optional(),
        }),
        z.object({ code: z.literal("REFERRAL_CREDIT"), amountPaise: paise, label: z.string().optional() }),
        z.object({ code: z.literal("WALLET_CREDIT"), amountPaise: paise, label: z.string().optional() }),
      ])
    )
    .optional(),
});

export const pricingRouter = router({
  quote: publicProcedure.input(pricingRequestSchema).query(({ input }) => calculatePrice(input)),
});
