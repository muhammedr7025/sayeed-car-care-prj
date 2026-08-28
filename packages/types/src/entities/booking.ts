import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PaiseSchema, Sha256HexSchema } from "../primitives";
import {
  BookingStatusSchema,
  JobStatusSchema,
  BeforePhotoAngleSchema,
  PaymentModeSchema,
} from "../schemas/enums";

/** PRD §18 `Booking` (PRD §5, §8.3). */
export const BookingSchema = z
  .object({
    id: IdSchema,
    customerId: IdSchema,
    vehicleId: IdSchema,
    addressId: IdSchema,
    serviceItemId: IdSchema,
    addOnIds: z.array(IdSchema).default([]),
    slotStartsAt: IsoDateTimeSchema,
    slotEndsAt: IsoDateTimeSchema,
    status: BookingStatusSchema,
    /** Correlates to the Pricing Engine result that produced `totalPaise`
     *  (non-negotiable #3, PRD §12). */
    priceTraceId: z.string().min(1),
    totalPaise: PaiseSchema,
    promoCode: z.string().optional(),
    paymentId: IdSchema.optional(),
    /** PAY-3 — `PAY_NOW` (prepay, default) or `PAY_AFTER` (detailer collects
     *  cash/UPI at completion). */
    paymentMode: PaymentModeSchema.default("PAY_NOW"),
    /** WAL-4 — wallet credit already folded into `totalPaise` at draft time;
     *  the matching ledger debit is written only once the booking confirms. */
    walletAppliedPaise: PaiseSchema.default(0),
    /** SUB-5 — set when this booking redeems a subscription credit (already
     *  folded into `totalPaise` as a 100%-off `SUBSCRIPTION` discount line);
     *  the matching credit redemption happens only once the booking confirms. */
    subscriptionId: IdSchema.optional(),
    createdAt: IsoDateTimeSchema,
  })
  .refine((b) => Date.parse(b.slotEndsAt) > Date.parse(b.slotStartsAt), {
    message: "slotEndsAt must be after slotStartsAt",
    path: ["slotEndsAt"],
  });
export type Booking = z.infer<typeof BookingSchema>;

/** PRD §18 `Job` — the worker-execution record (PRD §8.6, §9.2). */
export const JobSchema = z.object({
  id: IdSchema,
  bookingId: IdSchema,
  workerId: IdSchema.nullable().default(null),
  status: JobStatusSchema,
  enRouteAt: IsoDateTimeSchema.optional(),
  arrivedAt: IsoDateTimeSchema.optional(),
  startedAt: IsoDateTimeSchema.optional(),
  completedAt: IsoDateTimeSchema.optional(),
  beforePhotoIds: z.array(IdSchema).default([]),
  afterPhotoIds: z.array(IdSchema).default([]),
  checklistCompletionId: IdSchema.optional(),
  durationMinutes: z.number().int().nonnegative().optional(),
  /** Pre-existing damage noted on arrival — liability protection (PRD §8.6, §16). */
  conditionReport: z.string().max(4000).optional(),
});
export type Job = z.infer<typeof JobSchema>;

/** PRD §18 `ChecklistTemplate` (PRD §9.2, §11.6). */
export const ChecklistTemplateSchema = z.object({
  id: IdSchema,
  serviceItemId: IdSchema,
  version: z.number().int().positive().default(1),
  steps: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        required: z.boolean().default(true),
      })
    )
    .min(1),
});
export type ChecklistTemplate = z.infer<typeof ChecklistTemplateSchema>;

/** PRD §18 `ChecklistCompletion`. */
export const ChecklistCompletionSchema = z.object({
  id: IdSchema,
  jobId: IdSchema,
  templateId: IdSchema,
  completedStepKeys: z.array(z.string().min(1)).default([]),
  completedAt: IsoDateTimeSchema.optional(),
});
export type ChecklistCompletion = z.infer<typeof ChecklistCompletionSchema>;

/** PRD §18 `PhotoAsset` (PRD §8.6, §9.4). `sha256` is the idempotency key so a
 *  retried upload never creates a duplicate (build prompt §9.7). */
export const PhotoAssetSchema = z.object({
  id: IdSchema,
  jobId: IdSchema,
  kind: z.enum(["BEFORE", "AFTER"]),
  angle: BeforePhotoAngleSchema,
  storageKey: z.string().min(1),
  sha256: Sha256HexSchema,
  capturedAt: IsoDateTimeSchema,
  uploadedAt: IsoDateTimeSchema.optional(),
});
export type PhotoAsset = z.infer<typeof PhotoAssetSchema>;

/** PRD §18 `AdditionalWorkRequest` (PRD §8.7, §9.3). */
export const AdditionalWorkRequestSchema = z
  .object({
    id: IdSchema,
    jobId: IdSchema,
    catalogItemId: IdSchema.optional(),
    upsellItemId: IdSchema.optional(),
    customDescription: z.string().max(2000).optional(),
    quotedPricePaise: PaiseSchema,
    photoIds: z.array(IdSchema).default([]),
    status: z.enum(["PENDING", "APPROVED", "DECLINED", "EXPIRED"]),
    requiresManagerApproval: z.boolean().default(false),
    managerApprovedById: IdSchema.optional(),
    customerRespondedAt: IsoDateTimeSchema.optional(),
    expiresAt: IsoDateTimeSchema,
  })
  .refine(
    (r) => r.catalogItemId != null || r.upsellItemId != null || r.customDescription != null,
    {
      message: "an additional-work request needs a catalog item, an upsell item, or a custom description",
      path: ["catalogItemId"],
    }
  );
export type AdditionalWorkRequest = z.infer<typeof AdditionalWorkRequestSchema>;
