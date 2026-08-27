import { describe, it, expect } from "vitest";
import { PaymentSchema, InvoiceSchema } from "./billing";

describe("PaymentSchema", () => {
  const valid = {
    id: "pay_1",
    bookingId: "bk_1",
    provider: "RAZORPAY",
    amountPaise: 300000,
    status: "CAPTURED",
    createdAt: "2026-08-20T10:05:00+05:30",
  };

  it("defaults refundedPaise to 0", () => {
    expect(PaymentSchema.parse(valid).refundedPaise).toBe(0);
  });

  it("rejects a refund larger than the payment", () => {
    expect(() => PaymentSchema.parse({ ...valid, refundedPaise: 400000 })).toThrow();
  });

  it("rejects a non-Razorpay provider in Phase 1", () => {
    expect(() => PaymentSchema.parse({ ...valid, provider: "STRIPE" })).toThrow();
  });
});

describe("InvoiceSchema", () => {
  const line = {
    label: "Full Detailing — SUV",
    taxableValuePaise: 300000,
    gstRatePct: 18,
    cgstPaise: 27000,
    sgstPaise: 27000,
    igstPaise: 0,
  };

  it("accepts an invoice whose lines sum to the total", () => {
    const inv = InvoiceSchema.parse({
      id: "inv_1",
      bookingId: "bk_1",
      number: "SCC/2026/000123",
      issuedAt: "2026-09-01T13:00:00+05:30",
      lineItems: [line],
      totalPaise: 354000,
    });
    expect(inv.lineItems).toHaveLength(1);
  });

  it("rejects an invoice whose total does not reconcile to its lines", () => {
    expect(() =>
      InvoiceSchema.parse({
        id: "inv_2",
        bookingId: "bk_1",
        number: "SCC/2026/000124",
        issuedAt: "2026-09-01T13:00:00+05:30",
        lineItems: [line],
        totalPaise: 300000,
      })
    ).toThrow(/must sum to totalPaise/);
  });

  it("rejects an empty invoice", () => {
    expect(() =>
      InvoiceSchema.parse({
        id: "inv_3",
        bookingId: "bk_1",
        number: "SCC/2026/000125",
        issuedAt: "2026-09-01T13:00:00+05:30",
        lineItems: [],
        totalPaise: 0,
      })
    ).toThrow();
  });
});
