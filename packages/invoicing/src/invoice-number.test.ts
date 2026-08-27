import { describe, it, expect } from "vitest";
import { financialYearLabel, formatInvoiceNumber } from "./invoice-number";

describe("financialYearLabel", () => {
  it("is the same calendar year through March (still last FY)", () => {
    expect(financialYearLabel("2026-03-31T23:59:59Z")).toBe("2025-26");
    expect(financialYearLabel("2026-01-15T00:00:00Z")).toBe("2025-26");
  });

  it("rolls over on April 1st", () => {
    expect(financialYearLabel("2026-04-01T00:00:00Z")).toBe("2026-27");
  });

  it("stays through the rest of the calendar year", () => {
    expect(financialYearLabel("2026-12-31T00:00:00Z")).toBe("2026-27");
  });
});

describe("formatInvoiceNumber", () => {
  it("zero-pads the sequence to 6 digits", () => {
    expect(formatInvoiceNumber(123, "2026-27")).toBe("INV/2026-27/000123");
  });

  it("doesn't truncate a sequence longer than 6 digits", () => {
    expect(formatInvoiceNumber(1_234_567, "2026-27")).toBe("INV/2026-27/1234567");
  });

  it("rejects a non-positive sequence", () => {
    expect(() => formatInvoiceNumber(0, "2026-27")).toThrow();
    expect(() => formatInvoiceNumber(-1, "2026-27")).toThrow();
  });

  it("rejects a non-integer sequence", () => {
    expect(() => formatInvoiceNumber(1.5, "2026-27")).toThrow();
  });
});
