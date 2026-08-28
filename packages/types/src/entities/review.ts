import { z } from "zod";
import { IdSchema, IsoDateTimeSchema } from "../primitives";

/** Tags a customer can attach to a review (RATE-1, PRD §8.9). */
export const REVIEW_TAGS = [
  "PUNCTUAL",
  "THOROUGH",
  "POLITE",
  "GREAT_FINISH",
  "LATE",
  "RUSHED",
  "MISSED_SPOTS",
  "DAMAGE",
] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];
export const ReviewTagSchema = z.enum(REVIEW_TAGS);

/** PRD §18 `Review` — one per completed booking (RATE-1). */
export const ReviewSchema = z.object({
  id: IdSchema,
  bookingId: IdSchema,
  workerId: IdSchema.nullable().default(null),
  customerId: IdSchema,
  rating: z.number().int().min(1).max(5),
  tags: z.array(ReviewTagSchema).default([]),
  comment: z.string().max(2000).optional(),
  createdAt: IsoDateTimeSchema,
});
export type Review = z.infer<typeof ReviewSchema>;

export interface WorkerRatingSummary {
  workerId: string;
  averageRating: number;
  reviewCount: number;
  tagCounts: Partial<Record<ReviewTag, number>>;
}
