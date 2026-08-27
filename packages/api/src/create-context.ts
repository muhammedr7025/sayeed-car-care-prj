import {
  prisma,
  createPrismaOtpStore,
  createPrismaVehicleRepo,
  createPrismaCatalogRepo,
  createPrismaSchedulingRepo,
  createPrismaAddressRepo,
  createPrismaBookingRepo,
} from "@sayyed/db";
import type { Context, OtpServices } from "./context";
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
  };
  return { principal: null, prisma, otp, repos, now: () => Date.now() };
}
