import type { PrismaClient } from "@prisma/client";

/**
 * DPDP retention windows (NFR-4). Each value is the number of days a row of that
 * data class may be kept after it is created; `purgeExpiredPii` deletes anything
 * older. These are transient-PII / operational-PII classes with no downstream
 * legal-hold — invoices, bookings and their address snapshots are kept for the
 * statutory GST window and are not touched here.
 */
export const DPDP_RETENTION_DAYS = {
  /** One-time codes + the phone they were sent to (PRD §8.1). */
  otpChallenge: 2,
  /** "Notify me when live" leads for unserviceable addresses (PRD §8.2). */
  waitlistLead: 180,
  /** Razorpay webhook dedupe ledger — only needed while retries are possible. */
  processedWebhookEvent: 90,
} as const;

export type PiiDataClass = keyof typeof DPDP_RETENTION_DAYS;

export function isExpired(input: {
  createdAtIso: string;
  nowIso: string;
  retentionDays: number;
}): boolean {
  const ageMs = Date.parse(input.nowIso) - Date.parse(input.createdAtIso);
  return ageMs > input.retentionDays * 24 * 60 * 60 * 1000;
}

function cutoff(nowIso: string, retentionDays: number): Date {
  const d = new Date(nowIso);
  d.setUTCDate(d.getUTCDate() - retentionDays);
  return d;
}

/**
 * Deletes every PII row past its DPDP retention window. Idempotent: a second run
 * with no newly-expired rows deletes nothing. Meant to be driven by a daily cron
 * (INF-6 scheduler); returns per-class delete counts for the job log.
 */
export async function purgeExpiredPii(
  prisma: PrismaClient,
  opts: { nowIso: string },
): Promise<Record<PiiDataClass, number>> {
  const [otpChallenge, waitlistLead, processedWebhookEvent] = await Promise.all([
    prisma.otpChallenge.deleteMany({
      where: { createdAt: { lt: cutoff(opts.nowIso, DPDP_RETENTION_DAYS.otpChallenge) } },
    }),
    prisma.waitlistLead.deleteMany({
      where: { createdAt: { lt: cutoff(opts.nowIso, DPDP_RETENTION_DAYS.waitlistLead) } },
    }),
    prisma.processedWebhookEvent.deleteMany({
      where: { processedAt: { lt: cutoff(opts.nowIso, DPDP_RETENTION_DAYS.processedWebhookEvent) } },
    }),
  ]);

  return {
    otpChallenge: otpChallenge.count,
    waitlistLead: waitlistLead.count,
    processedWebhookEvent: processedWebhookEvent.count,
  };
}
