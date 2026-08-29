import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PaiseSchema } from "../primitives";
import { ServiceTierSchema, bySegment } from "../schemas/enums";

/** PRD §18 `ServiceCatalogItem` (PRD §8.3, §11.1). */
export const ServiceCatalogItemSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  tier: ServiceTierSchema,
  description: z.string().max(4000).default(""),
  durationMinutes: z.number().int().positive(),
  inclusions: z.array(z.string().min(1)).default([]),
  samplePhotoStorageKeys: z.array(z.string().min(1)).default([]),
  /** Base price per vehicle segment, in paise (PRD §6, §11.1). All four segments
   *  must be present — the Pricing Engine multiplies this by the segment factor. */
  basePriceBySegment: bySegment(PaiseSchema),
  active: z.boolean().default(true),
  createdAt: IsoDateTimeSchema,
});
export type ServiceCatalogItem = z.infer<typeof ServiceCatalogItemSchema>;

/** PRD §18 `AddOn` (PRD §8.3). Additive line in the Pricing Engine. */
export const AddOnSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().max(2000).default(""),
  pricePaise: PaiseSchema,
  active: z.boolean().default(true),
  createdAt: IsoDateTimeSchema,
});
export type AddOn = z.infer<typeof AddOnSchema>;

const upsellItemFields = {
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().max(2000).default(""),
  minPricePaise: PaiseSchema,
  maxPricePaise: PaiseSchema,
  active: z.boolean().default(true),
  createdAt: IsoDateTimeSchema,
};
const upsellBandValid = (item: { minPricePaise: number; maxPricePaise: number }) =>
  item.maxPricePaise >= item.minPricePaise;
const upsellBandRefinement: { message: string; path: string[] } = {
  message: "maxPricePaise must be >= minPricePaise",
  path: ["maxPricePaise"],
};

/** What a worker may pitch mid-job (ADM-3, PRD §9.3) — distinct from the
 *  primary service tiers. A price band, not a fixed price: `additionalWork.raise`
 *  only auto-approves a quote that falls in `[minPricePaise, maxPricePaise]`. */
export const UpsellItemSchema = z.object(upsellItemFields).refine(upsellBandValid, upsellBandRefinement);
export type UpsellItem = z.infer<typeof UpsellItemSchema>;

/** New-item input (no `id`/`createdAt` yet) — same band invariant (ADM-3). */
export const NewUpsellItemSchema = z
  .object(upsellItemFields)
  .omit({ id: true, createdAt: true })
  .refine(upsellBandValid, upsellBandRefinement);
export type NewUpsellItem = z.infer<typeof NewUpsellItemSchema>;

/** PRD §18 `PriceRule` (PRD §11.1). The dynamic-pricing config the Pricing
 *  Engine consumes — surcharges and discounts, each itemised separately. */
export const PriceRuleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ZONE_SURCHARGE"),
    id: IdSchema,
    zoneId: IdSchema,
    amountPaise: PaiseSchema,
    active: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal("PEAK_SLOT_SURCHARGE"),
    id: IdSchema,
    amountPaise: PaiseSchema,
    appliesFrom: IsoDateTimeSchema,
    appliesTo: IsoDateTimeSchema,
    active: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal("PROMO"),
    id: IdSchema,
    code: z.string().min(3).max(32),
    percentOff: z.number().gt(0).lte(100).optional(),
    amountOffPaise: PaiseSchema.optional(),
    expiresAt: IsoDateTimeSchema,
    maxRedemptions: z.number().int().positive().optional(),
    active: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal("REFERRAL_CREDIT"),
    id: IdSchema,
    amountPaise: PaiseSchema,
    active: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal("SUBSCRIPTION_DISCOUNT"),
    id: IdSchema,
    planId: IdSchema,
    percentOff: z.number().gt(0).lte(100),
    active: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal("DEMAND_SURGE_TOGGLE"),
    id: IdSchema,
    zoneId: IdSchema,
    /** Unlike every other rule kind, there's no `amountPaise` here — the
     *  surcharge itself is computed live by `computeDemandSurcharge`
     *  (PRICE-1) from the zone's current utilization, not a fixed admin-set
     *  value. This rule is purely the per-zone on/off switch (PRICE-2). */
    active: z.boolean().default(true),
  }),
]);
export type PriceRule = z.infer<typeof PriceRuleSchema>;

/** New-rule input (no `id` yet) + the cross-field rule that a PROMO must
 *  carry a discount value (ADM-2). */
export const NewPriceRuleSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("ZONE_SURCHARGE"), zoneId: IdSchema, amountPaise: PaiseSchema, active: z.boolean().default(true) }),
    z.object({
      kind: z.literal("PEAK_SLOT_SURCHARGE"),
      amountPaise: PaiseSchema,
      appliesFrom: IsoDateTimeSchema,
      appliesTo: IsoDateTimeSchema,
      active: z.boolean().default(true),
    }),
    z.object({
      kind: z.literal("PROMO"),
      code: z.string().min(3).max(32),
      percentOff: z.number().gt(0).lte(100).optional(),
      amountOffPaise: PaiseSchema.optional(),
      expiresAt: IsoDateTimeSchema,
      maxRedemptions: z.number().int().positive().optional(),
      active: z.boolean().default(true),
    }),
    z.object({ kind: z.literal("REFERRAL_CREDIT"), amountPaise: PaiseSchema, active: z.boolean().default(true) }),
    z.object({ kind: z.literal("SUBSCRIPTION_DISCOUNT"), planId: IdSchema, percentOff: z.number().gt(0).lte(100), active: z.boolean().default(true) }),
    z.object({ kind: z.literal("DEMAND_SURGE_TOGGLE"), zoneId: IdSchema, active: z.boolean().default(true) }),
  ])
  .superRefine((rule, ctx) => {
    if (rule.kind === "PROMO" && rule.percentOff == null && rule.amountOffPaise == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "a promo needs either percentOff or amountOffPaise (ADM-2)",
        path: ["percentOff"],
      });
    }
  });
export type NewPriceRuleInput = z.infer<typeof NewPriceRuleSchema>;
