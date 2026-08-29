import {
  prisma,
  createPrismaOtpStore,
  createPrismaVehicleRepo,
  createPrismaCatalogRepo,
  createPrismaSchedulingRepo,
  createPrismaAddressRepo,
  createPrismaBookingRepo,
  createPrismaProcessedEventStore,
  createPrismaZoneRepo,
  createPrismaWaitlistRepo,
  createPrismaSocietyRepo,
  createPrismaUserRepo,
  createPrismaHubRepo,
  createPrismaShiftRepo,
  createPrismaJobRepo,
  createPrismaPromoRepo,
  createPrismaPhotoRepo,
  createPrismaChecklistRepo,
  createPrismaManagerDashboardRepo,
  createPrismaInvoiceRepo,
  createPrismaQcRepo,
  createPrismaPriceRuleRepo,
  createPrismaAuditRepo,
  createPrismaAdminReportsRepo,
  createPrismaAdditionalWorkRepo,
  createPrismaReviewRepo,
  createPrismaTipRepo,
  createPrismaHistoryRepo,
  createPrismaNotificationRepo,
  createPrismaConsumableRepo,
  createPrismaUpsellRepo,
  createPrismaWalletRepo,
  createPrismaReferralRepo,
  createPrismaPerformanceRepo,
  createPrismaInventoryRepo,
  createPrismaSubscriptionPlanRepo,
  createPrismaSubscriptionRepo,
  createPrismaMarketingRepo,
  createPrismaCampaignRepo,
  createPrismaNpsRepo,
  createPrismaClaimRepo,
} from "@sayyed/db";
import { createInMemoryRealtimeChannel } from "@sayyed/realtime";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Context, OtpServices, PaymentServices, MediaStorage, SessionLike } from "./context";
import { principalFromSession } from "./context";
import type { Repos } from "./repos";

/** GPS-1 — module-level singleton, not created per-request (mirrors the
 *  `prisma` singleton below). A real production deployment needs the actual
 *  Pusher/Ably adapter (INF2-1): this in-memory channel only fans out within
 *  one Node process, which is enough for local dev / a single instance, but
 *  not a substitute for a hosted pub/sub service across multiple instances. */
const realtimeChannel = createInMemoryRealtimeChannel();

/**
 * Base tRPC context shared by every portal's route handler.
 *
 * `session` is whatever the portal's own `auth()` resolved (AUTH-3) — passing
 * it in (rather than a `Request`) keeps `@sayyed/api` free of any dependency
 * on `next-auth`, so every portal's Auth.js config stays fully separate
 * (non-negotiable #4). Phase 1 TODO: route `otp.sendCode` through the
 * Notification Engine (WhatsApp/SMS); set `otp.config.hashCode` to
 * HMAC-SHA256 with `process.env.OTP_SECRET`.
 */
export function createBaseContext(session?: SessionLike | null): Context {
  const otp: OtpServices = {
    store: createPrismaOtpStore(prisma),
    now: () => Date.now(),
    sendCode: (phone, code) => {
      console.info(`[otp] code ${code} for ${phone} — wire the Notification Engine`);
    },
    ...(process.env["AUTH_SECRET"] ? { authSecret: process.env["AUTH_SECRET"] } : {}),
  };
  const repos: Repos = {
    vehicle: createPrismaVehicleRepo(prisma),
    catalog: createPrismaCatalogRepo(prisma),
    scheduling: createPrismaSchedulingRepo(prisma),
    address: createPrismaAddressRepo(prisma),
    booking: createPrismaBookingRepo(prisma),
    zone: createPrismaZoneRepo(prisma),
    waitlist: createPrismaWaitlistRepo(prisma),
    society: createPrismaSocietyRepo(prisma),
    user: createPrismaUserRepo(prisma),
    hub: createPrismaHubRepo(prisma),
    shift: createPrismaShiftRepo(prisma),
    job: createPrismaJobRepo(prisma),
    promo: createPrismaPromoRepo(prisma),
    photo: createPrismaPhotoRepo(prisma),
    checklist: createPrismaChecklistRepo(prisma),
    managerDashboard: createPrismaManagerDashboardRepo(prisma),
    invoice: createPrismaInvoiceRepo(prisma),
    qc: createPrismaQcRepo(prisma),
    priceRule: createPrismaPriceRuleRepo(prisma),
    audit: createPrismaAuditRepo(prisma),
    adminReports: createPrismaAdminReportsRepo(prisma),
    additionalWork: createPrismaAdditionalWorkRepo(prisma),
    review: createPrismaReviewRepo(prisma),
    tip: createPrismaTipRepo(prisma),
    history: createPrismaHistoryRepo(prisma),
    notification: createPrismaNotificationRepo(prisma),
    consumable: createPrismaConsumableRepo(prisma),
    upsell: createPrismaUpsellRepo(prisma),
    wallet: createPrismaWalletRepo(prisma),
    referral: createPrismaReferralRepo(prisma),
    performance: createPrismaPerformanceRepo(prisma),
    inventory: createPrismaInventoryRepo(prisma),
    subscriptionPlan: createPrismaSubscriptionPlanRepo(prisma),
    subscription: createPrismaSubscriptionRepo(prisma),
    marketing: createPrismaMarketingRepo(prisma),
    campaign: createPrismaCampaignRepo(prisma),
    nps: createPrismaNpsRepo(prisma),
    claim: createPrismaClaimRepo(prisma),
    processedEvents: createPrismaProcessedEventStore(prisma),
  };
  const payments: PaymentServices = {
    keyId: process.env["RAZORPAY_KEY_ID"] ?? "",
    async createOrder(payload) {
      const keyId = process.env["RAZORPAY_KEY_ID"];
      const keySecret = process.env["RAZORPAY_KEY_SECRET"];
      if (!keyId || !keySecret) {
        throw new Error("Razorpay is not configured (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET)");
      }
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const res = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Basic ${auth}` },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(`Razorpay order creation failed with status ${res.status}`);
      }
      const data = (await res.json()) as { id: string };
      return { id: data.id };
    },
  };
  /** INF-7 — S3-compatible presigned uploads (AWS S3 or Cloudflare R2, both
   *  speak the same API; `MEDIA_ENDPOINT` overrides the endpoint for R2).
   *  Throws a clear, actionable error if unconfigured rather than silently
   *  no-opping — mirrors `payments.createOrder`'s Razorpay-credentials check
   *  above. The signed URL itself can't be verified against a real bucket in
   *  this environment; only the "throws when unconfigured" path is testable. */
  const media: MediaStorage = {
    async createUploadUrl({ key, contentType }) {
      const bucket = process.env["MEDIA_BUCKET"];
      const region = process.env["MEDIA_REGION"];
      const accessKeyId = process.env["MEDIA_ACCESS_KEY_ID"];
      const secretAccessKey = process.env["MEDIA_SECRET_ACCESS_KEY"];
      if (!bucket || !region || !accessKeyId || !secretAccessKey) {
        throw new Error(
          "Media storage is not configured (MEDIA_BUCKET / MEDIA_REGION / MEDIA_ACCESS_KEY_ID / MEDIA_SECRET_ACCESS_KEY)"
        );
      }
      const endpoint = process.env["MEDIA_ENDPOINT"];
      const client = new S3Client({
        region,
        credentials: { accessKeyId, secretAccessKey },
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      });
      const uploadUrl = await getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
        { expiresIn: 900 }
      );
      return { uploadUrl };
    },
  };

  const invoiceDelivery = {
    deliver: ({ invoiceNumber, bookingId, toEmail }: { invoiceNumber: string; bookingId: string; toEmail: string | null }) => {
      console.info(
        `[invoice] ${invoiceNumber} for booking ${bookingId} → ${toEmail ?? "(no email on file)"} — wire storage (INF-7) + email (INF-6)`
      );
    },
  };
  const notificationSender = {
    send: ({ event, channels, bookingId }: { event: string; channels: string[]; bookingId: string }) => {
      console.info(
        `[notify] ${event} for booking ${bookingId} via ${channels.join("+")} — wire the Notification Engine (INF-6)`
      );
    },
  };
  return {
    principal: principalFromSession(session),
    prisma,
    otp,
    payments,
    media,
    repos,
    invoiceDelivery,
    notificationSender,
    realtime: realtimeChannel,
    // SUB-3 — no Razorpay Subscriptions credentials yet (INF2-3); `null`
    // until wired, matching `payments`'s own pre-credential state.
    subscriptionPayments: null,
    now: () => Date.now(),
  };
}
