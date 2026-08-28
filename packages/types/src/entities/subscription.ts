import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PaiseSchema } from "../primitives";
import { SubscriptionCadenceSchema, SubscriptionStatusSchema } from "../schemas/enums";

const subscriptionPlanFields = {
  id: IdSchema,
  name: z.string().min(1),
  cadence: SubscriptionCadenceSchema,
  /** Services included per billing period — what `creditsRemaining` resets
   *  to on each renewal (SUB-6). */
  includedCredits: z.number().int().positive(),
  pricePaise: PaiseSchema,
  active: z.boolean().default(true),
  createdAt: IsoDateTimeSchema,
};

/** PRD §8.5 subscription plan (SUB-1) — admin-defined, what a customer
 *  subscribes to. `active: false` is the retire path, same convention as
 *  every other catalog. */
export const SubscriptionPlanSchema = z.object(subscriptionPlanFields);
export type SubscriptionPlan = z.infer<typeof SubscriptionPlanSchema>;

export const NewSubscriptionPlanSchema = z.object(subscriptionPlanFields).omit({ id: true, createdAt: true });
export type NewSubscriptionPlan = z.infer<typeof NewSubscriptionPlanSchema>;

/** PRD §8.5 a customer's subscription (SUB-2). One row per customer per
 *  plan they've ever subscribed to. */
export const SubscriptionSchema = z.object({
  id: IdSchema,
  customerId: IdSchema,
  planId: IdSchema,
  status: SubscriptionStatusSchema,
  currentPeriodEnd: IsoDateTimeSchema,
  creditsRemaining: z.number().int().nonnegative(),
  /** When the current pause began (SUB-4) — `null` unless `status` is
   *  `PAUSED`. `resume` uses it to extend `currentPeriodEnd` by however long
   *  the pause lasted, so a customer never loses paid-for days. */
  pausedAt: IsoDateTimeSchema.nullable().default(null),
  createdAt: IsoDateTimeSchema,
});
export type Subscription = z.infer<typeof SubscriptionSchema>;
