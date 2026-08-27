import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import {
  verifyCheckoutSignature,
  verifyWebhookSignature,
  assertWebhookSignature,
  PaymentSignatureError,
} from "./razorpay";

const sign = (data: string, secret: string) =>
  createHmac("sha256", secret).update(data, "utf8").digest("hex");

describe("verifyCheckoutSignature", () => {
  const base = { orderId: "order_123", paymentId: "pay_456", keySecret: "sk_test" };

  it("accepts a correct signature over 'orderId|paymentId'", () => {
    const signature = sign("order_123|pay_456", "sk_test");
    expect(verifyCheckoutSignature({ ...base, signature })).toBe(true);
  });

  it("rejects a tampered payload", () => {
    const signature = sign("order_123|pay_456", "sk_test");
    expect(verifyCheckoutSignature({ ...base, paymentId: "pay_999", signature })).toBe(false);
  });

  it("rejects the wrong key secret", () => {
    const signature = sign("order_123|pay_456", "sk_test");
    expect(verifyCheckoutSignature({ ...base, keySecret: "sk_other", signature })).toBe(false);
  });

  it("returns false (does not throw) for a malformed signature", () => {
    expect(verifyCheckoutSignature({ ...base, signature: "not-hex" })).toBe(false);
    expect(verifyCheckoutSignature({ ...base, signature: "" })).toBe(false);
  });
});

describe("verifyWebhookSignature / assertWebhookSignature", () => {
  const rawBody = '{"event":"payment.captured","payload":{}}';
  const webhookSecret = "whsec_test";

  it("accepts a signature over the raw body", () => {
    const signature = sign(rawBody, webhookSecret);
    expect(verifyWebhookSignature({ rawBody, signature, webhookSecret })).toBe(true);
    expect(() => assertWebhookSignature({ rawBody, signature, webhookSecret })).not.toThrow();
  });

  it("rejects a body that was modified after signing", () => {
    const signature = sign(rawBody, webhookSecret);
    expect(
      verifyWebhookSignature({ rawBody: rawBody + " ", signature, webhookSecret })
    ).toBe(false);
  });

  it("assertWebhookSignature throws PaymentSignatureError on a bad signature", () => {
    expect(() =>
      assertWebhookSignature({ rawBody, signature: "deadbeef", webhookSecret })
    ).toThrow(PaymentSignatureError);
  });
});
