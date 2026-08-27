import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaSchedulingRepo } from "./scheduling-repo";

function mockPrisma(opts: {
  zone?: { active?: boolean; workerCapacity?: number; payAfterEnabled?: boolean } | null;
  bookingCount?: number;
}) {
  const bookingWhere: Array<Record<string, unknown>> = [];
  const prisma = {
    zone: {
      findUnique: vi.fn(async () => opts.zone ?? null),
    },
    booking: {
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        bookingWhere.push(where);
        return opts.bookingCount ?? 0;
      }),
    },
  } as unknown as PrismaClient;
  return { prisma, bookingWhere };
}

describe("createPrismaSchedulingRepo", () => {
  it("isZoneActive reflects the row, defaulting to false when the zone is missing", async () => {
    const a = createPrismaSchedulingRepo(mockPrisma({ zone: { active: true } }).prisma);
    const b = createPrismaSchedulingRepo(mockPrisma({ zone: { active: false } }).prisma);
    const c = createPrismaSchedulingRepo(mockPrisma({ zone: null }).prisma);
    expect(await a.isZoneActive("z1")).toBe(true);
    expect(await b.isZoneActive("z1")).toBe(false);
    expect(await c.isZoneActive("z1")).toBe(false);
  });

  it("zoneCapacity returns workerCapacity, or 0 when missing", async () => {
    const a = createPrismaSchedulingRepo(mockPrisma({ zone: { workerCapacity: 4 } }).prisma);
    const b = createPrismaSchedulingRepo(mockPrisma({ zone: null }).prisma);
    expect(await a.zoneCapacity("z1")).toBe(4);
    expect(await b.zoneCapacity("z1")).toBe(0);
  });

  it("zonePayAfterEnabled reflects the row, defaulting to false", async () => {
    const a = createPrismaSchedulingRepo(mockPrisma({ zone: { payAfterEnabled: true } }).prisma);
    const b = createPrismaSchedulingRepo(mockPrisma({ zone: { payAfterEnabled: false } }).prisma);
    const c = createPrismaSchedulingRepo(mockPrisma({ zone: null }).prisma);
    expect(await a.zonePayAfterEnabled("z1")).toBe(true);
    expect(await b.zonePayAfterEnabled("z1")).toBe(false);
    expect(await c.zonePayAfterEnabled("z1")).toBe(false);
  });

  it("overlappingAssignments filters by zone, occupying status and slot overlap", async () => {
    const { prisma, bookingWhere } = mockPrisma({ bookingCount: 3 });
    const count = await createPrismaSchedulingRepo(prisma).overlappingAssignments(
      "z1",
      "2026-09-01T09:00:00+05:30",
      "2026-09-01T10:00:00+05:30"
    );
    expect(count).toBe(3);

    const where = bookingWhere[0] ?? {};
    expect(where).toMatchObject({
      address: { zoneId: "z1" },
      status: { in: ["CONFIRMED", "WORKER_ASSIGNED", "IN_SERVICE"] },
    });
    expect((where["slotStartsAt"] as { lt: Date }).lt.toISOString()).toBe(
      new Date("2026-09-01T10:00:00+05:30").toISOString()
    );
    expect((where["slotEndsAt"] as { gt: Date }).gt.toISOString()).toBe(
      new Date("2026-09-01T09:00:00+05:30").toISOString()
    );
  });
});
