import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { Invoice } from "@sayyed/types";
import { createPrismaInvoiceRepo } from "./invoice-repo";

const invoice: Invoice = {
  id: "inv_1",
  bookingId: "bk_1",
  number: "INV/2026-27/000001",
  issuedAt: "2026-08-27T10:00:00.000Z",
  lineItems: [
    { label: "Full Detailing", taxableValuePaise: 300_000, gstRatePct: 18, cgstPaise: 27_000, sgstPaise: 27_000, igstPaise: 0 },
  ],
  totalPaise: 354_000,
};

describe("createPrismaInvoiceRepo", () => {
  it("getByBookingId maps the row (lineItems Json → typed, pdfStorageKey optional)", async () => {
    const findUnique = vi.fn(async () => ({
      id: "inv_1",
      bookingId: "bk_1",
      number: "INV/2026-27/000001",
      issuedAt: new Date("2026-08-27T10:00:00.000Z"),
      lineItems: invoice.lineItems,
      totalPaise: 354_000,
      pdfStorageKey: "invoices/bk_1/x.pdf",
      createdAt: new Date(),
    }));
    const prisma = { invoice: { findUnique } } as unknown as PrismaClient;

    const out = await createPrismaInvoiceRepo(prisma).getByBookingId("bk_1");
    expect(out).toMatchObject({ number: "INV/2026-27/000001", pdfStorageKey: "invoices/bk_1/x.pdf" });
    expect(findUnique).toHaveBeenCalledWith({ where: { bookingId: "bk_1" } });
  });

  it("countInFinancialYear filters by the FY segment of the number", async () => {
    const count = vi.fn(async () => 4);
    const prisma = { invoice: { count } } as unknown as PrismaClient;
    expect(await createPrismaInvoiceRepo(prisma).countInFinancialYear("2026-27")).toBe(4);
    expect(count).toHaveBeenCalledWith({ where: { number: { contains: "/2026-27/" } } });
  });

  it("save upserts on bookingId and returns the mapped invoice", async () => {
    const upsert = vi.fn(async () => ({
      id: "inv_1",
      bookingId: "bk_1",
      number: invoice.number,
      issuedAt: new Date(invoice.issuedAt),
      lineItems: invoice.lineItems,
      totalPaise: invoice.totalPaise,
      pdfStorageKey: "invoices/bk_1/x.pdf",
      createdAt: new Date(),
    }));
    const prisma = { invoice: { upsert } } as unknown as PrismaClient;

    const out = await createPrismaInvoiceRepo(prisma).save({ invoice, pdfStorageKey: "invoices/bk_1/x.pdf" });
    expect(out.pdfStorageKey).toBe("invoices/bk_1/x.pdf");
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { bookingId: "bk_1" } })
    );
  });
});
