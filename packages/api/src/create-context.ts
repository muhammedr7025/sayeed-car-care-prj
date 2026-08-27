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
} from "@sayyed/db";
import type { Context, OtpServices, PaymentServices } from "./context";
import type { Repos } from "./repos";

/**
 * Base tRPC context shared by every portal's route handler.
 *
 * Phase 1 TODO: resolve `principal` from the request session (Auth.js); route
 * `otp.sendCode` through the Notification Engine (WhatsApp/SMS); set
 * `otp.config.hashCode` to HMAC-SHA256 with `process.env.OTP_SECRET`.
 */
export function createBaseContext(_req?: Request): Context {
  const otp: OtpServices = {
    store: createPrismaOtpStore(prisma),
    now: () => Date.now(),
    sendCode: (phone, code) => {
      console.info(`[otp] code ${code} for ${phone} — wire the Notification Engine`);
    },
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
  return { principal: null, prisma, otp, payments, repos, now: () => Date.now() };
}
