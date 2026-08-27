import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaOtpStore, type OtpChallengeRow } from "./otp-store";

/** Minimal in-memory stand-in for the `otpChallenge` Prisma delegate. */
function mockPrisma() {
  const rows = new Map<string, OtpChallengeRow>();
  return {
    otpChallenge: {
      create: vi.fn(async ({ data }: { data: OtpChallengeRow }) => {
        rows.set(data.id, data);
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Omit<OtpChallengeRow, "id"> }) => {
          rows.set(where.id, { id: where.id, ...data });
        }
      ),
      count: vi.fn(
        async ({ where }: { where: { phone: string; createdAt: { gte: Date } } }) => {
          let n = 0;
          for (const row of rows.values()) {
            if (row.phone === where.phone && row.createdAt >= where.createdAt.gte) n += 1;
          }
          return n;
        }
      ),
    },
  } as unknown as PrismaClient;
}

const challenge = {
  id: "a",
  phone: "+919886100000",
  codeHash: "h",
  createdAtMs: 1_700_000_000_000,
  expiresAtMs: 1_700_000_300_000,
  attempts: 0,
  consumed: false,
};

describe("createPrismaOtpStore", () => {
  it("round-trips ms timestamps through DateTime columns", async () => {
    const store = createPrismaOtpStore(mockPrisma());
    await store.create(challenge);
    expect(await store.get("a")).toEqual(challenge);
  });

  it("returns null for a missing id", async () => {
    expect(await createPrismaOtpStore(mockPrisma()).get("nope")).toBeNull();
  });

  it("save() persists updated attempts / consumed", async () => {
    const store = createPrismaOtpStore(mockPrisma());
    await store.create(challenge);
    await store.save({ ...challenge, attempts: 3, consumed: true });
    expect(await store.get("a")).toMatchObject({ attempts: 3, consumed: true });
  });

  it("countSince filters by phone and a >= createdAt cutoff", async () => {
    const store = createPrismaOtpStore(mockPrisma());
    await store.create({ ...challenge, id: "a", phone: "+91A", createdAtMs: 100 });
    await store.create({ ...challenge, id: "b", phone: "+91A", createdAtMs: 300 });
    await store.create({ ...challenge, id: "c", phone: "+91B", createdAtMs: 300 });
    expect(await store.countSince("+91A", 150)).toBe(1);
    expect(await store.countSince("+91A", 0)).toBe(2);
    expect(await store.countSince("+91B", 0)).toBe(1);
  });
});
