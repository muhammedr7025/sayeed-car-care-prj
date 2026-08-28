import { z } from "zod";
import { IdSchema, IsoDateTimeSchema } from "../primitives";
import { ConsumableItemSchema } from "../schemas/enums";

/** One consumable-usage entry logged against a job (WKR-2). */
export const ConsumableUsageSchema = z.object({
  id: IdSchema,
  jobId: IdSchema,
  item: ConsumableItemSchema,
  quantity: z.number().int().positive(),
  loggedAt: IsoDateTimeSchema,
});
export type ConsumableUsageEntry = z.infer<typeof ConsumableUsageSchema>;
