import type { Invoice } from "@sayyed/types";

/** Escape the three characters that are special inside a PDF text string. */
function esc(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function rupees(paise: number): string {
  return `INR ${(paise / 100).toFixed(2)}`;
}

/** The lines of text the invoice PDF shows, top to bottom. */
export function invoicePdfLines(invoice: Invoice): string[] {
  const lines: string[] = [
    "TAX INVOICE",
    `Invoice no: ${invoice.number}`,
    `Issued: ${invoice.issuedAt}`,
    `Booking: ${invoice.bookingId}`,
    "",
  ];
  for (const li of invoice.lineItems) {
    lines.push(`${li.label}`);
    lines.push(
      `  Taxable ${rupees(li.taxableValuePaise)}  GST ${li.gstRatePct}%` +
        `  CGST ${rupees(li.cgstPaise)}  SGST ${rupees(li.sgstPaise)}  IGST ${rupees(li.igstPaise)}`
    );
  }
  lines.push("");
  lines.push(`Total payable: ${rupees(invoice.totalPaise)}`);
  return lines;
}

/**
 * Renders a GST invoice to a minimal, valid single-page PDF (INV-2). Pure —
 * no libraries, no I/O. Enough to be opened by any PDF reader and to be
 * archived / emailed; a richer branded template is a later polish.
 */
export function renderInvoicePdf(invoice: Invoice): Uint8Array {
  const text = invoicePdfLines(invoice)
    .map((line, i) => (i === 0 ? `(${esc(line)}) Tj` : `T* (${esc(line)}) Tj`))
    .join("\n");
  const content = `BT /F1 11 Tf 50 792 Td 14 TL\n${text}\nET`;

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}
