import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verified-phone proof token (PRD §8.1, §9.1; AUTH-3).
 *
 * `auth.verifyOtp` already consumes the OTP challenge (it can't be checked
 * twice), so Auth.js's Credentials provider can't re-run `verifyOtp` itself
 * to establish trust. Instead `verifyOtp` mints one of these — a short-lived,
 * server-signed token proving "this phone completed OTP verification just
 * now" — and the Credentials provider's `authorize()` validates *that*
 * instead. HMAC-SHA256, timing-safe compare (mirrors `@sayyed/payments`'s
 * Razorpay signature verification).
 */

const DEFAULT_TTL_MS = 5 * 60_000;

export class VerifiedPhoneTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VerifiedPhoneTokenError";
  }
}

function hmacHex(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export interface IssueVerifiedPhoneTokenOptions {
  secret: string;
  nowMs: number;
  /** Defaults to 5 minutes — just long enough to complete the sign-in redirect. */
  ttlMs?: number;
}

/** Mints a token proving `phone` just completed OTP verification. */
export function issueVerifiedPhoneToken(phone: string, opts: IssueVerifiedPhoneTokenOptions): string {
  const exp = opts.nowMs + (opts.ttlMs ?? DEFAULT_TTL_MS);
  const payload = `${phone}.${exp}`;
  const signature = hmacHex(payload, opts.secret);
  return Buffer.from(`${payload}.${signature}`, "utf8").toString("base64url");
}

export interface VerifyVerifiedPhoneTokenOptions {
  secret: string;
  nowMs: number;
}

/** Validates a token minted by `issueVerifiedPhoneToken`, returning the phone. */
export function verifyVerifiedPhoneToken(token: string, opts: VerifyVerifiedPhoneTokenOptions): string {
  let decoded: string;
  try {
    decoded = Buffer.from(token, "base64url").toString("utf8");
  } catch {
    throw new VerifiedPhoneTokenError("malformed verified-phone token");
  }

  const parts = decoded.split(".");
  if (parts.length !== 3) {
    throw new VerifiedPhoneTokenError("malformed verified-phone token");
  }
  const [phone, expText, signature] = parts as [string, string, string];
  const exp = Number(expText);
  if (!phone || !Number.isFinite(exp)) {
    throw new VerifiedPhoneTokenError("malformed verified-phone token");
  }

  const expected = hmacHex(`${phone}.${expText}`, opts.secret);
  if (!safeEqualHex(expected, signature)) {
    throw new VerifiedPhoneTokenError("verified-phone token signature is invalid");
  }
  if (opts.nowMs > exp) {
    throw new VerifiedPhoneTokenError("verified-phone token has expired");
  }
  return phone;
}
