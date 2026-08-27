import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, PaiseSchema } from "../primitives";

/** PRD §18 `Payment` (PRD §8.4, §11.4). Razorpay only in Phase 1. */
export const PaymentSchema = z
  .object({
    id: IdSchema,
    bookingId: IdSchema,
    provider: z.literal("RAZORPAY"),
    providerPaymentId: z.string().optional(),
    amountPaise: PaiseSchema,
    status: z.enum([
      "CREATED",
      "AUTHORIZED",
      "CAPTURED",
      "FAILED",
      "REFUNDED",
      "PARTIALLY_REFUNDED",
    ]),
    method: z.string().optional(),
    capturedAt: IsoDateTimeSchema.optional(),
    refundedPaise: PaiseSchema.default(0),
    createdAt: IsoDateTimeSchema,
  })
  .refine((p) => p.refundedPaise <= p.amountPaise, {
    message: "refundedPaise cannot exceed amountPaise",
    path: ["refundedPaise"],
  });
export type Payment = z.infer<typeof PaymentSchema>;

/** One GST line on an invoice (PRD §8.8, §11.4, §13). */
export const InvoiceLineItemSchema = z.object({
  label: z.string().min(1),
  hsnSac: z.string().optional(),
  taxableValuePaise: PaiseSchema,
  gstRatePct: z.number().gte(0).lte(28),
  cgstPaise: PaiseSchema,
  sgstPaise: PaiseSchema,
  igstPaise: PaiseSchema,
});
export type InvoiceLineItem = z.infer<typeof InvoiceLineItemSchema>;

/** PRD §18 `Invoice` — GST-compliant, saved permanently to vehicle history. */
export const InvoiceSchema = z
  .object({
    id: IdSchema,
    bookingId: IdSchema,
    number: z.string().min(1),
    issuedAt: IsoDateTimeSchema,
    lineItems: z.array(InvoiceLineItemSchema).min(1),
    totalPaise: PaiseSchema,
    pdfStorageKey: z.string().optional(),
  })
  .refine(
    (inv) =>
      inv.lineItems.reduce(
        (sum, li) =>
          sum + li.taxableValuePaise + li.cgstPaise + li.sgstPaise + li.igstPaise,
        0
      ) === inv.totalPaise,
    { message: "line items (taxable + CGST + SGST + IGST) must sum to totalPaise", path: ["totalPaise"] }
  );
export type Invoice = z.infer<typeof InvoiceSchema>;
