import { z } from "zod";
import { IdSchema, IsoDateTimeSchema } from "../primitives";

/** One customer's NPS response per booking (NPS-2) — mirrors `Review`'s
 *  one-per-booking convention (RATE-1), but is a distinct entity: `Review`
 *  is a service-quality signal (1-5 stars + tags), NPS is a loyalty/
 *  referral signal (PRD §11.7 lists them as separate KPIs). */
export const NpsResponseSchema = z.object({
  id: IdSchema,
  bookingId: IdSchema,
  customerId: IdSchema,
  /** 0-10, "how likely are you to recommend us". */
  score: z.number().int().min(0).max(10),
  comment: z.string().max(2000).optional(),
  createdAt: IsoDateTimeSchema,
});
export type NpsResponse = z.infer<typeof NpsResponseSchema>;
