import type { InvoiceRepo, Invoice, InvoiceLineItem } from "@sayyed/types";
import type { PrismaClient, Invoice as PrismaInvoice } from "@prisma/client";

function fromRow(row: PrismaInvoice): Invoice {
  return {
    id: row.id,
    bookingId: row.bookingId,
    number: row.number,
    issuedAt: row.issuedAt.toISOString(),
    lineItems: row.lineItems as InvoiceLineItem[],
    totalPaise: row.totalPaise,
    ...(row.pdfStorageKey != null ? { pdfStorageKey: row.pdfStorageKey } : {}),
  };
}

/** `InvoiceRepo` backed by the `Invoice` table (PRD §8.8; INV-2). */
export function createPrismaInvoiceRepo(prisma: PrismaClient): InvoiceRepo {
  return {
    async getByBookingId(bookingId) {
      const row = await prisma.invoice.findUnique({ where: { bookingId } });
      return row ? fromRow(row) : null;
    },
    async countInFinancialYear(financialYear) {
      return prisma.invoice.count({ where: { number: { contains: `/${financialYear}/` } } });
    },
    async save({ invoice, pdfStorageKey }) {
      const data = {
        bookingId: invoice.bookingId,
        number: invoice.number,
        issuedAt: new Date(invoice.issuedAt),
        lineItems: invoice.lineItems as unknown as object,
        totalPaise: invoice.totalPaise,
        pdfStorageKey,
      };
      const row = await prisma.invoice.upsert({
        where: { bookingId: invoice.bookingId },
        create: data,
        update: data,
      });
      return fromRow(row);
    },
  };
}
