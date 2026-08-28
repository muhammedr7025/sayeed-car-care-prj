import { describe, it, expect, vi } from "vitest";
import { DPDP_RETENTION_DAYS, isExpired, purgeExpiredPii } from "./retention";

describe("isExpired (NFR-4 DPDP retention)", () => {
  const now = "2026-08-28T00:00:00.000Z";

  it("is true once the row is older than its retention window", () => {
    expect(isExpired({ createdAtIso: "2026-06-01T00:00:00.000Z", nowIso: now, retentionDays: 30 })).toBe(true);
  });

  it("is false while the row is still inside the window", () => {
    expect(isExpired({ createdAtIso: "2026-08-20T00:00:00.000Z", nowIso: now, retentionDays: 30 })).toBe(false);
  });

  it("treats the exact boundary as not yet expired", () => {
    expect(isExpired({ createdAtIso: "2026-07-29T00:00:00.000Z", nowIso: now, retentionDays: 30 })).toBe(false);
  });

  it("publishes a policy window for every transient-PII data class", () => {
    expect(DPDP_RETENTION_DAYS.otpChallenge).toBeGreaterThan(0);
    expect(DPDP_RETENTION_DAYS.waitlistLead).toBeGreaterThan(0);
    expect(DPDP_RETENTION_DAYS.processedWebhookEvent).toBeGreaterThan(0);
  });
});

describe("purgeExpiredPii (NFR-4)", () => {
  it("deletes each data class with a cutoff derived from its own retention window", async () => {
    const seen: Record<string, unknown> = {};
    const mk = (key: string) =>
      vi.fn(async (arg: unknown) => {
        seen[key] = arg;
        return { count: 3 };
      });
    const prisma = {
      otpChallenge: { deleteMany: mk("otp") },
      waitlistLead: { deleteMany: mk("waitlist") },
      processedWebhookEvent: { deleteMany: mk("webhook") },
    };

    const result = await purgeExpiredPii(prisma as never, { nowIso: "2026-08-28T00:00:00.000Z" });

    expect(result).toEqual({ otpChallenge: 3, waitlistLead: 3, processedWebhookEvent: 3 });

    const expectedOtpCutoff = new Date("2026-08-28T00:00:00.000Z");
    expectedOtpCutoff.setUTCDate(expectedOtpCutoff.getUTCDate() - DPDP_RETENTION_DAYS.otpChallenge);
    expect(seen["otp"]).toEqual({ where: { createdAt: { lt: expectedOtpCutoff } } });
    expect(seen["webhook"]).toMatchObject({ where: { processedAt: { lt: expect.any(Date) } } });
  });
});
