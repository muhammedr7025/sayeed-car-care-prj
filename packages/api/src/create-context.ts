import { prisma, createPrismaOtpStore } from "@sayyed/db";
import type { Context, OtpServices } from "./context";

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
  return { principal: null, prisma, otp };
}
