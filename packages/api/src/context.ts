import type { Principal, OtpStore, OtpConfig } from "@sayyed/auth";
import type { PrismaClient } from "@sayyed/db";
import type { RazorpayOrderPayload } from "@sayyed/payments";
import type { Repos } from "./repos";

/** OTP dependencies for the `auth` router — wired per portal in Phase 1. */
export interface OtpServices {
  store: OtpStore;
  /** Non-negotiable: production supplies `config.hashCode` (HMAC-SHA256). */
  config?: OtpConfig;
  /** Deliver the code out-of-band (WhatsApp / SMS via the Notification Engine). */
  sendCode: (phone: string, code: string) => Promise<void> | void;
  /** Injected clock (ms since epoch). */
  now: () => number;
}

/** Razorpay dependencies for the `payment` router (PRD §8.4). */
export interface PaymentServices {
  createOrder: (payload: RazorpayOrderPayload) => Promise<{ id: string }>;
  /** Public key handed to the client-side checkout widget — never the secret. */
  keyId: string;
}

/**
 * Request context for every tRPC procedure.
 *
 * `principal` is resolved from the session by each portal's route handler;
 * `prisma` is the shared client; `otp`/`payments` are the OTP and Razorpay
 * service bundles. All nullable in the Phase 0/1 skeleton — route handlers pass
 * `null` until each is wired.
 */
export interface Context {
  principal: Principal | null;
  prisma: PrismaClient | null;
  otp: OtpServices | null;
  payments: PaymentServices | null;
  repos: Repos | null;
  /** Server clock (ms since epoch) — injected so time-dependent procedures are testable. */
  now: () => number;
}
