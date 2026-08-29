import type { Principal, OtpStore, OtpConfig } from "@sayyed/auth";
import type { Role } from "@sayyed/types";
import type { PrismaClient } from "@sayyed/db";
import type { RazorpayOrderPayload } from "@sayyed/payments";
import type { RealtimeChannel } from "@sayyed/realtime";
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
  /**
   * Signs the short-lived "verified phone" token `verifyOtp` hands back on
   * success (AUTH-3) — `process.env.AUTH_SECRET` in production. Optional so
   * portals that don't issue sessions from OTP (yet) can omit it.
   */
  authSecret?: string;
}

/**
 * The minimal shape of a resolved Auth.js session — each portal calls its own
 * `auth()` and hands the result to `createBaseContext`, so `@sayyed/api` never
 * depends on `next-auth` itself (portals stay fully separate, non-negotiable #4).
 */
export interface SessionLike {
  user?: { id: string; role: Role; zoneIds?: readonly string[] } | null;
}

/** Derives a `Principal` from a resolved session, or `null` when signed out. */
export function principalFromSession(session: SessionLike | null | undefined): Principal | null {
  if (!session?.user) return null;
  return { userId: session.user.id, role: session.user.role, zoneIds: session.user.zoneIds ?? [] };
}

/** Razorpay dependencies for the `payment` router (PRD §8.4). */
export interface PaymentServices {
  createOrder: (payload: RazorpayOrderPayload) => Promise<{ id: string }>;
  /** Public key handed to the client-side checkout widget — never the secret. */
  keyId: string;
}

/**
 * Presigned-upload storage for worker/customer photo evidence (INF-7). The
 * real implementation is a thin adapter over an S3-compatible bucket
 * (AWS S3 or Cloudflare R2, both speak the same API) — `createUploadUrl`
 * throws if `MEDIA_*` credentials (`.env.example`) aren't configured, same convention as
 * `PaymentServices.createOrder`'s Razorpay-credentials check. Read-side
 * signed URLs are still `packages/api/src/photo-url.ts`'s documented
 * placeholder — a real bucket is needed to produce a working signed GET URL
 * at all, so there is nothing safe to build there without one.
 */
export interface MediaStorage {
  /** `key` is always derived server-side by the caller (never accepted
   *  from the client) so a caller can never write outside their own
   *  authorized namespace — see `packages/api/src/routers/media.ts`. */
  createUploadUrl: (input: { key: string; contentType: string }) => Promise<{ uploadUrl: string }>;
}

/** Delivers a generated invoice PDF out-of-band (INV-2) — email today,
 *  WhatsApp later. The PDF bytes are real; real storage/transport is the
 *  `INF-6`/`INF-7` gap, so the dev implementation just logs. */
export interface InvoiceDelivery {
  deliver: (args: { invoiceNumber: string; bookingId: string; pdf: Uint8Array; toEmail: string | null }) => Promise<void> | void;
}

/** Sets up billing for a new subscription (SUB-3) — a UPI Autopay mandate via
 *  Razorpay Subscriptions in production (INF2-3) — and charges an existing
 *  mandate on renewal (SUB-6). */
export interface SubscriptionPaymentPort {
  setupMandate: (args: {
    customerId: string;
    planId: string;
    amountPaise: number;
    cadence: string;
  }) => Promise<{ mandateId: string }>;
  /** Charges the customer's standing mandate for one billing period (SUB-6).
   *  Throws on failure — the caller must not advance `currentPeriodEnd` or
   *  reset credits unless this resolves. */
  charge: (args: { customerId: string; planId: string; amountPaise: number }) => Promise<{ chargeId: string }>;
}

/** Sends a customer notification for a business event (NOTIF-1). Real
 *  WhatsApp/email transport is `INF-6`; the dev implementation logs. The
 *  outbox has already de-duplicated, so this fires at most once per event. */
export interface NotificationSender {
  send: (args: {
    event: string;
    channels: string[];
    bookingId: string;
    payload: Record<string, unknown>;
  }) => Promise<void> | void;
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
  /** INF-7 — `null` until `MEDIA_S3_*` credentials are wired. */
  media: MediaStorage | null;
  repos: Repos | null;
  invoiceDelivery: InvoiceDelivery | null;
  notificationSender: NotificationSender | null;
  /** GPS-1 — the real-time position/status fan-out. `null` until wired. */
  realtime: RealtimeChannel | null;
  /** SUB-3 — `null` until INF2-3 credentials are wired. */
  subscriptionPayments: SubscriptionPaymentPort | null;
  /** Server clock (ms since epoch) — injected so time-dependent procedures are testable. */
  now: () => number;
}
