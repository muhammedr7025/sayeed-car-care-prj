import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  computeInvoice,
  renderInvoicePdf,
  financialYearLabel,
  formatInvoiceNumber,
  type InvoiceLineInput,
} from "@sayyed/invoicing";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { notify } from "../notify";

/** GST rate for car-care services (PRD §8.8). One flat rate for now — a
 *  per-category rate table is an ADM-1 follow-up. */
const SERVICE_GST_RATE_PCT = 18;
/** Phase 1 is Bengaluru-only, so supply and place-of-supply are both
 *  Karnataka → every invoice is an intra-state (CGST+SGST) supply. */
const SUPPLIER_STATE = "KA";

/** Prices shown to customers are GST-inclusive (Indian consumer norm), so
 *  the taxable value is backed out of the charged amount. */
function backOutTaxable(gstInclusivePaise: number, ratePct: number): number {
  return Math.round(gstInclusivePaise / (1 + ratePct / 100));
}

export const invoiceRouter = router({
  /**
   * Generates (or returns the already-generated) GST invoice for a
   * COMPLETED booking (INV-2). Idempotent — one invoice per booking, saved
   * permanently. Returns the PDF as base64 so the client can offer a
   * download; the same bytes are handed to `ctx.invoiceDelivery` for email
   * (a dev-logging stub until `INF-6`/`INF-7`). The stored `pdfStorageKey`
   * is a placeholder pending real object storage (`INF-7`).
   */
  forBooking: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const { booking: bookingRepo, catalog, vehicle, invoice: invoiceRepo } = ctx.repos;

      const booking = await bookingRepo.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      if (booking.status !== "COMPLETED") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "an invoice is only issued once the job is completed",
        });
      }

      const existing = await invoiceRepo.getByBookingId(booking.id);
      if (existing) {
        return { invoice: existing, pdfBase64: Buffer.from(renderInvoicePdf(existing)).toString("base64") };
      }

      const service = await catalog.getById(booking.serviceItemId);
      if (!service) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "service no longer available" });
      const car = await vehicle.getById(booking.vehicleId);
      if (!car) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "vehicle no longer available" });
      const addOns = await catalog.addOnsByIds(booking.addOnIds);

      const lines: InvoiceLineInput[] = [
        {
          label: `${service.name} (${car.segment})`,
          taxableValuePaise: backOutTaxable(service.basePriceBySegment[car.segment], SERVICE_GST_RATE_PCT),
          gstRatePct: SERVICE_GST_RATE_PCT,
        },
        ...addOns.map((addOn) => ({
          label: addOn.name,
          taxableValuePaise: backOutTaxable(addOn.pricePaise, SERVICE_GST_RATE_PCT),
          gstRatePct: SERVICE_GST_RATE_PCT,
        })),
      ];

      const issuedAt = new Date(ctx.now()).toISOString();
      const fy = financialYearLabel(issuedAt);
      const sequence = (await invoiceRepo.countInFinancialYear(fy)) + 1;

      const invoice = computeInvoice({
        id: `inv_${booking.id}`,
        bookingId: booking.id,
        number: formatInvoiceNumber(sequence, fy),
        issuedAt,
        lines,
        supplierStateCode: SUPPLIER_STATE,
        customerStateCode: SUPPLIER_STATE,
      });

      const pdf = renderInvoicePdf(invoice);
      const pdfStorageKey = `invoices/${booking.id}/${invoice.number.replace(/\//g, "-")}.pdf`;
      const saved = await invoiceRepo.save({ invoice, pdfStorageKey });

      await ctx.invoiceDelivery?.deliver({
        invoiceNumber: saved.number,
        bookingId: booking.id,
        pdf,
        toEmail: null,
      });

      // WA-3 — only on first generation, never on the idempotent "already
      // generated" early-return above, so a repeat forBooking call (the
      // procedure's own idempotency) never re-fires the notification either.
      await notify(ctx, "INVOICE_READY", booking.id, { invoiceNumber: saved.number });

      return { invoice: saved, pdfBase64: Buffer.from(pdf).toString("base64") };
    }),
});
