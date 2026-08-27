import { InvoiceSchema, type Invoice, type InvoiceLineItem } from "@sayyed/types";
import { splitGst } from "./gst";

export interface InvoiceLineInput {
  label: string;
  hsnSac?: string;
  /** Pre-tax value, in paise (non-negotiable #3: this must trace back to
   *  whatever priced the line — typically the Pricing Engine's result). */
  taxableValuePaise: number;
  /** This line's GST rate — service categories are taxed differently
   *  (e.g. most detailing services at 18%, some retail add-ons at 28%). */
  gstRatePct: number;
}

export interface ComputeInvoiceInput {
  id: string;
  bookingId: string;
  number: string;
  issuedAt: string;
  lines: readonly InvoiceLineInput[];
  /** GST state codes (PRD §8.8) — same code on both sides is an intra-state
   *  supply (CGST+SGST); different codes are inter-state (IGST). */
  supplierStateCode: string;
  customerStateCode: string;
}

/**
 * Computes a GST-compliant `Invoice` from priced line items (PRD §8.8,
 * §11.4; INV-1). Pure and synchronous — persistence, PDF rendering, and
 * emailing are `INV-2`'s job, not this function's.
 *
 * The result is parsed through `InvoiceSchema` before returning, so a bug
 * that ever let a line's tax split drift from `totalPaise` fails loudly
 * here rather than silently shipping a non-reconciling invoice.
 */
export function computeInvoice(input: ComputeInvoiceInput): Invoice {
  if (input.lines.length === 0) {
    throw new Error("an invoice needs at least one line item");
  }

  const interState = input.supplierStateCode !== input.customerStateCode;

  const lineItems: InvoiceLineItem[] = input.lines.map((line) => {
    const { cgstPaise, sgstPaise, igstPaise } = splitGst(line.taxableValuePaise, line.gstRatePct, interState);
    return {
      label: line.label,
      ...(line.hsnSac ? { hsnSac: line.hsnSac } : {}),
      taxableValuePaise: line.taxableValuePaise,
      gstRatePct: line.gstRatePct,
      cgstPaise,
      sgstPaise,
      igstPaise,
    };
  });

  const totalPaise = lineItems.reduce(
    (sum, li) => sum + li.taxableValuePaise + li.cgstPaise + li.sgstPaise + li.igstPaise,
    0
  );

  return InvoiceSchema.parse({
    id: input.id,
    bookingId: input.bookingId,
    number: input.number,
    issuedAt: input.issuedAt,
    lineItems,
    totalPaise,
  });
}
