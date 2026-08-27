/** India's financial year runs 1 April – 31 March. "2026-27" for any date
 *  from 2026-04-01 through 2027-03-31. */
export function financialYearLabel(dateIso: string): string {
  const d = new Date(dateIso);
  const year = d.getUTCFullYear();
  const isBeforeApril = d.getUTCMonth() < 3; // Jan/Feb/Mar are still last FY
  const startYear = isBeforeApril ? year - 1 : year;
  const endYearShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endYearShort}`;
}

/**
 * A GST-compliant, consecutively-numbered invoice reference (PRD §8.8):
 * `INV/<financial year>/<6-digit sequence>`. The sequence itself must come
 * from a persisted, per-financial-year counter (`INV-2`'s job) — this only
 * formats it.
 */
export function formatInvoiceNumber(sequence: number, financialYear: string): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`invoice sequence must be a positive integer, got ${sequence}`);
  }
  return `INV/${financialYear}/${String(sequence).padStart(6, "0")}`;
}
