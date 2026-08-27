import { describe, it, expect } from "vitest";
import { buildOrderPayload } from "./orders";

describe("buildOrderPayload", () => {
  it("maps a booking to a Razorpay order request (amount in paise, INR, receipt = bookingId)", () => {
    expect(buildOrderPayload({ bookingId: "bk_1", amountPaise: 420_000 })).toEqual({
      amount: 420_000,
      currency: "INR",
      receipt: "bk_1",
      notes: { bookingId: "bk_1" },
    });
  });

  it("allows a currency override", () => {
    expect(buildOrderPayload({ bookingId: "bk_1", amountPaise: 100, currency: "USD" }).currency).toBe(
      "USD"
    );
  });

  it("rejects a non-positive or fractional amount", () => {
    expect(() => buildOrderPayload({ bookingId: "bk_1", amountPaise: 0 })).toThrow(RangeError);
    expect(() => buildOrderPayload({ bookingId: "bk_1", amountPaise: -1 })).toThrow(RangeError);
    expect(() => buildOrderPayload({ bookingId: "bk_1", amountPaise: 99.5 })).toThrow(RangeError);
  });
});
