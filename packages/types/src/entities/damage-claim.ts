import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PaiseSchema } from "../primitives";

/** State machine (CLAIM-1, PHASE-3-BACKLOG §0 — the PRD names only
 *  "investigation workflow (photo evidence review, resolution +
 *  compensation approval)", §11.8, with no concrete states). A simplified
 *  version of the backlog's own sketch: `APPROVED` always proceeds to
 *  `COMPENSATED` in this flow (there's no "approved but never paid" state
 *  to model, since CLAIM-4/5 set the compensation amount as part of
 *  approving), so a separate `CLOSED` terminal never has a distinct
 *  transition trigger and was dropped. */
export const DAMAGE_CLAIM_STATUSES = ["OPEN", "UNDER_REVIEW", "APPROVED", "REJECTED", "COMPENSATED"] as const;
export type DamageClaimStatus = (typeof DAMAGE_CLAIM_STATUSES)[number];

/** A customer-raised damage claim against a completed booking (CLAIM-1..5).
 *  Evidence is a reference to existing `PhotoAsset`s (JOB-3/JOB-5's
 *  before/after set) — never a re-upload. */
export const DamageClaimSchema = z.object({
  id: IdSchema,
  bookingId: IdSchema,
  jobId: IdSchema,
  customerId: IdSchema,
  description: z.string().min(1).max(2000),
  status: z.enum(DAMAGE_CLAIM_STATUSES),
  /** Set once a manager reviews (`UNDER_REVIEW`) — a recommendation only;
   *  never what finalizes the claim (CLAIM-3). */
  managerId: IdSchema.nullable().default(null),
  managerRecommendsApprove: z.boolean().nullable().default(null),
  /** Set only once an admin resolves to `APPROVED` (CLAIM-4) — `null` for
   *  `REJECTED`, always non-null by `COMPENSATED`. */
  compensationPaise: PaiseSchema.nullable().default(null),
  resolvedByAdminId: IdSchema.nullable().default(null),
  createdAt: IsoDateTimeSchema,
});
export type DamageClaim = z.infer<typeof DamageClaimSchema>;
