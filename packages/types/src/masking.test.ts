import { describe, it, expect } from "vitest";
import { assertNoRawCustomerPhone, RawPhoneLeakError, FORBIDDEN_PHONE_KEYS } from "./masking";
import type { WorkerJobCard } from "./worker-job-card";

/**
 * Non-negotiable #5 / PRD §13: the shared contract both `@sayyed/api`
 * (server-side, at the source) and `@sayyed/api-client` (the Worker Portal
 * client, as a backstop) run every response through.
 */
describe("assertNoRawCustomerPhone", () => {
  const validCard: WorkerJobCard = {
    jobId: "job_1",
    status: "ASSIGNED",
    customer: {
      displayName: "Priya S.",
      maskedPhone: "•••• •• 4821",
      callProxyToken: "ct_9f2a1c",
    },
    vehicle: { segment: "LUXURY", makeModel: "BMW 5 Series", plateMasked: "KA •• •• 1234" },
    addressLine: "Prestige Lakeside Habitat, Tower 4",
    mapDeepLink: "https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946",
    specialInstructions: ["Call security gate on arrival"],
  };

  it("accepts a fully masked job card, including a real map deep-link with coordinates", () => {
    expect(() => assertNoRawCustomerPhone(validCard)).not.toThrow();
  });

  it("does not false-positive on digit-dense but harmless strings (regression)", () => {
    // Concatenated lat/lng, order ids, and other multi-digit strings must
    // never register as a "raw phone" just because they contain 10+ digits.
    expect(() => assertNoRawCustomerPhone("destination=12.9716,77.5946")).not.toThrow();
    expect(() => assertNoRawCustomerPhone("order_1700000000000")).not.toThrow();
    expect(() => assertNoRawCustomerPhone("2026-08-27T09:00:00+05:30")).not.toThrow();
  });

  it("rejects a forbidden raw-phone field name anywhere in the response", () => {
    const leaky = { ...validCard, customer: { ...validCard.customer, phone: "+91 98861 24821" } };
    expect(() => assertNoRawCustomerPhone(leaky)).toThrow(RawPhoneLeakError);
  });

  it("rejects a raw 10-digit mobile hidden inside a free-text string", () => {
    const leaky = { ...validCard, specialInstructions: ["ring 9886124821 at the gate"] };
    expect(() => assertNoRawCustomerPhone(leaky)).toThrow(/leaked/i);
  });

  it("rejects a +91-prefixed number in a nested array of notes", () => {
    const leaky = { notes: [{ text: "backup contact +919886124821" }] };
    expect(() => assertNoRawCustomerPhone(leaky)).toThrow(RawPhoneLeakError);
  });

  it("rejects a hyphenated mobile number", () => {
    expect(() => assertNoRawCustomerPhone("call 98861-24821 now")).toThrow(RawPhoneLeakError);
  });

  it("FORBIDDEN_PHONE_KEYS covers the common field-name spellings", () => {
    expect(FORBIDDEN_PHONE_KEYS).toContain("phone");
    expect(FORBIDDEN_PHONE_KEYS).toContain("mobile");
    expect(FORBIDDEN_PHONE_KEYS).toContain("whatsapp");
  });
});
