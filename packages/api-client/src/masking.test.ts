import { describe, it, expect } from "vitest";
import { assertNoRawCustomerPhone, RawPhoneLeakError } from "./masking";
import type { WorkerJobCard } from "./worker";

/**
 * Non-negotiable #5 / PRD §13: contract test on the Worker Portal API client.
 * Fails if a raw customer phone number is ever present in a response.
 */
describe("Worker Portal — customer phone masking contract", () => {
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
    mapDeepLink: "https://maps.google/?q=...",
    specialInstructions: ["Call security gate on arrival"],
  };

  it("accepts a fully masked job card", () => {
    expect(() => assertNoRawCustomerPhone(validCard)).not.toThrow();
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

  // The runtime enforcement (worker client pipes every response through this
  // guard; `callViaProxy` takes a token only) is covered in `worker.test.ts`.
});
