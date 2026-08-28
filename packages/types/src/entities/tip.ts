import { z } from "zod";
import { IdSchema, IsoDateTimeSchema } from "../primitives";
import { MAX_TIP_PAISE } from "../domain";

/** PRD §8.4 tip — a voluntary post-service payment, tracked as its own line,
 *  one per booking (TIP-1). Never part of the service total or the GST invoice. */
export const TipSchema = z.object({
  id: IdSchema,
  bookingId: IdSchema,
  amountPaise: z.number().int().positive().max(MAX_TIP_PAISE),
  createdAt: IsoDateTimeSchema,
});
export type Tip = z.infer<typeof TipSchema>;
