import { describe, it, expect } from "vitest";
import type { Invoice } from "@sayyed/types";
import { renderInvoicePdf, invoicePdfLines } from "./render-pdf";

const invoice: Invoice = {
  id: "inv_1",
  bookingId: "bk_1",
  number: "INV/2026-27/000042",
  issuedAt: "2026-08-27T10:00:00.000Z",
  lineItems: [
    {
      label: "Full Detailing (SUV)",
      taxableValuePaise: 380_000,
      gstRatePct: 18,
      cgstPaise: 34_200,
      sgstPaise: 34_200,
      igstPaise: 0,
    },
  ],
  totalPaise: 448_400,
};

describe("invoicePdfLines", () => {
  it("includes the invoice number, each line item, and the total", () => {
    const lines = invoicePdfLines(invoice);
    expect(lines).toContain("Invoice no: INV/2026-27/000042");
    expect(lines.some((l) => l.includes("Full Detailing (SUV)"))).toBe(true);
    expect(lines.some((l) => l.includes("Total payable: INR 4484.00"))).toBe(true);
  });
});

describe("renderInvoicePdf", () => {
  it("produces bytes that start with the PDF header and end with the EOF marker", () => {
    const bytes = renderInvoicePdf(invoice);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/Type /Catalog");
    expect(text).toContain("startxref");
  });

  it("escapes parentheses in a label so the content stream stays valid", () => {
    const bytes = renderInvoicePdf({
      ...invoice,
      lineItems: [{ ...invoice.lineItems[0]!, label: "Wash (deluxe)" }],
    });
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("Wash \\(deluxe\\)");
  });

  it("declares an accurate stream /Length", () => {
    const text = new TextDecoder().decode(renderInvoicePdf(invoice));
    const declared = Number(/\/Length (\d+) >>\s*\nstream\n/.exec(text)?.[1]);
    const stream = /stream\n([\s\S]*?)\nendstream/.exec(text)?.[1] ?? "";
    expect(stream.length).toBe(declared);
  });
});
