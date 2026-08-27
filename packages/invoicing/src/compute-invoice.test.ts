import { describe, it, expect } from "vitest";
import { computeInvoice, type ComputeInvoiceInput } from "./compute-invoice";

const base: ComputeInvoiceInput = {
  id: "inv_1",
  bookingId: "bk_1",
  number: "INV/2026-27/000001",
  issuedAt: "2026-08-27T05:10:00Z",
  lines: [{ label: "Premium Wash", taxableValuePaise: 100_000, gstRatePct: 18 }],
  supplierStateCode: "KA",
  customerStateCode: "KA",
};

describe("computeInvoice", () => {
  it("computes an intra-state invoice with CGST + SGST", () => {
    const invoice = computeInvoice(base);
    expect(invoice.lineItems).toEqual([
      {
        label: "Premium Wash",
        taxableValuePaise: 100_000,
        gstRatePct: 18,
        cgstPaise: 9_000,
        sgstPaise: 9_000,
        igstPaise: 0,
      },
    ]);
    expect(invoice.totalPaise).toBe(118_000);
  });

  it("computes an inter-state invoice with IGST only", () => {
    const invoice = computeInvoice({ ...base, customerStateCode: "MH" });
    expect(invoice.lineItems[0]).toMatchObject({ cgstPaise: 0, sgstPaise: 0, igstPaise: 18_000 });
    expect(invoice.totalPaise).toBe(118_000);
  });

  it("sums multiple lines at different GST rates (per service category)", () => {
    const invoice = computeInvoice({
      ...base,
      lines: [
        { label: "Full Detailing", taxableValuePaise: 300_000, gstRatePct: 18 },
        { label: "Ceramic Coating Kit", taxableValuePaise: 200_000, gstRatePct: 28, hsnSac: "3405" },
      ],
    });
    // Line 1: 300,000 + 18% (9%+9%) = 300,000 + 54,000 = 354,000
    // Line 2: 200,000 + 28% (14%+14%) = 200,000 + 56,000 = 256,000
    expect(invoice.totalPaise).toBe(354_000 + 256_000);
    expect(invoice.lineItems[1]).toMatchObject({ hsnSac: "3405", cgstPaise: 28_000, sgstPaise: 28_000 });
  });

  it("handles a 0% (exempt) line", () => {
    const invoice = computeInvoice({ ...base, lines: [{ label: "Goodwill discount item", taxableValuePaise: 50_000, gstRatePct: 0 }] });
    expect(invoice.lineItems[0]).toMatchObject({ cgstPaise: 0, sgstPaise: 0, igstPaise: 0 });
    expect(invoice.totalPaise).toBe(50_000);
  });

  it("always reconciles — totalPaise is exactly taxable + tax across every line, and InvoiceSchema's own refine never rejects it", () => {
    const invoice = computeInvoice({
      ...base,
      lines: [
        { label: "A", taxableValuePaise: 100_001, gstRatePct: 18 },
        { label: "B", taxableValuePaise: 200_050, gstRatePct: 5 },
        { label: "C", taxableValuePaise: 33_333, gstRatePct: 28 },
      ],
    });
    const reconciled = invoice.lineItems.reduce(
      (sum, li) => sum + li.taxableValuePaise + li.cgstPaise + li.sgstPaise + li.igstPaise,
      0
    );
    expect(reconciled).toBe(invoice.totalPaise);
  });

  it("omits hsnSac when not provided", () => {
    const invoice = computeInvoice(base);
    expect(invoice.lineItems[0]).not.toHaveProperty("hsnSac");
  });

  it("rejects an invoice with no line items", () => {
    expect(() => computeInvoice({ ...base, lines: [] })).toThrow(/at least one line item/);
  });

  it("carries the id, bookingId, number, and issuedAt through unchanged", () => {
    const invoice = computeInvoice(base);
    expect(invoice).toMatchObject({
      id: "inv_1",
      bookingId: "bk_1",
      number: "INV/2026-27/000001",
      issuedAt: "2026-08-27T05:10:00Z",
    });
  });
});
