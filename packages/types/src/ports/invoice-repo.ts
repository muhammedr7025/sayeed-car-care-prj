import type { Invoice } from "../entities/billing";

/** Persistence for GST invoices (INV-2). One invoice per completed booking,
 *  saved permanently (vehicle service history). */
export interface InvoiceRepo {
  getByBookingId(bookingId: string): Promise<Invoice | null>;
  /** How many invoices already exist in a financial year — the next
   *  sequence number is this + 1. */
  countInFinancialYear(financialYear: string): Promise<number>;
  save(input: { invoice: Invoice; pdfStorageKey: string }): Promise<Invoice>;
}
