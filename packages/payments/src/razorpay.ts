import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay signature verification (PRD §7.2, §8.4). No raw card data touches our
 * servers — Razorpay does; here we only verify HMAC-SHA256 signatures.
 */

export class PaymentSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentSignatureError";
  }
}

function hmacHex(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("hex");
}

/** Timing-safe hex-digest comparison; false (not a throw) on any length mismatch. */
function safeEqualHex(computedHex: string, providedHex: string): boolean {
  const a = Buffer.from(computedHex, "hex");
  const b = Buffer.from(providedHex, "hex");
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface CheckoutSignatureInput {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}

/** Verifies the `razorpay_signature` returned to the browser after checkout. */
export function verifyCheckoutSignature(input: CheckoutSignatureInput): boolean {
  const expected = hmacHex(`${input.orderId}|${input.paymentId}`, input.keySecret);
  return safeEqualHex(expected, input.signature);
}

export interface WebhookSignatureInput {
  /** The exact raw request body bytes as a UTF-8 string. */
  rawBody: string;
  /** The `x-razorpay-signature` header value. */
  signature: string;
  webhookSecret: string;
}

/** Verifies an incoming webhook's `x-razorpay-signature`. */
export function verifyWebhookSignature(input: WebhookSignatureInput): boolean {
  return safeEqualHex(hmacHex(input.rawBody, input.webhookSecret), input.signature);
}

/** Throwing variant for the webhook route handler. */
export function assertWebhookSignature(input: WebhookSignatureInput): void {
  if (!verifyWebhookSignature(input)) {
    throw new PaymentSignatureError("webhook signature verification failed");
  }
}
