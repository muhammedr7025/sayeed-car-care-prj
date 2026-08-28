import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaManagerDashboardRepo } from "./manager-dashboard-repo";

function bookingRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    slotStartsAt: new Date("2026-08-27T03:30:00.000Z"), // 09:00 IST
    job: null,
    ...over,
  };
}

const params = {
  zoneId: "zone_koramangala",
  rangeStartIso: "2026-08-27T00:00:00+05:30",
  rangeEndIso: "2026-08-28T00:00:00+05:30",
  nowIso: "2026-08-27T04:00:00.000Z",
  slaGraceMinutes: 15,
};

describe("createPrismaManagerDashboardRepo", () => {
  it("queries bookings filtered by the zone (via address) and the slot range", async () => {
    const findMany = vi.fn(async () => []);
    const prisma = { booking: { findMany } } as unknown as PrismaClient;

    await createPrismaManagerDashboardRepo(prisma).getZoneDashboard(params);

    expect(findMany).toHaveBeenCalledWith({
      where: {
        address: { zoneId: "zone_koramangala" },
        slotStartsAt: { gte: new Date(params.rangeStartIso), lt: new Date(params.rangeEndIso) },
      },
      select: { slotStartsAt: true, job: { select: { status: true, arrivedAt: true } } },
    });
  });

  it("counts bookings, in-progress jobs, and completed vs pending", async () => {
    const findMany = vi.fn(async () => [
      bookingRow({ job: { status: "IN_PROGRESS", arrivedAt: null } }),
      bookingRow({ job: { status: "COMPLETED", arrivedAt: new Date("2026-08-27T03:35:00.000Z") } }),
      bookingRow({ job: { status: "ASSIGNED", arrivedAt: null } }),
      bookingRow({ job: null }),
    ]);
    const prisma = { booking: { findMany } } as unknown as PrismaClient;

    const result = await createPrismaManagerDashboardRepo(prisma).getZoneDashboard(params);

    expect(result.bookingsToday).toBe(4);
    expect(result.jobsInProgress).toBe(1);
    expect(result.completedToday).toBe(1);
    expect(result.pendingToday).toBe(3);
  });

  it("counts ADDITIONAL_WORK as in-progress too", async () => {
    const findMany = vi.fn(async () => [bookingRow({ job: { status: "ADDITIONAL_WORK", arrivedAt: null } })]);
    const prisma = { booking: { findMany } } as unknown as PrismaClient;
    const result = await createPrismaManagerDashboardRepo(prisma).getZoneDashboard(params);
    expect(result.jobsInProgress).toBe(1);
  });

  it("flags an SLA breach for a late arrival, and not for one within the grace period", async () => {
    const findMany = vi.fn(async () => [
      bookingRow({ job: { status: "IN_PROGRESS", arrivedAt: new Date("2026-08-27T03:50:00.000Z") } }), // 20min late
      bookingRow({ job: { status: "IN_PROGRESS", arrivedAt: new Date("2026-08-27T03:35:00.000Z") } }), // 5min late
    ]);
    const prisma = { booking: { findMany } } as unknown as PrismaClient;
    const result = await createPrismaManagerDashboardRepo(prisma).getZoneDashboard(params);
    expect(result.slaBreaches).toBe(1);
  });

  it("flags an SLA breach for a not-yet-arrived booking past the grace threshold, using the server clock", async () => {
    const findMany = vi.fn(async () => [bookingRow({ job: null })]);
    const prisma = { booking: { findMany } } as unknown as PrismaClient;
    const result = await createPrismaManagerDashboardRepo(prisma).getZoneDashboard(params);
    expect(result.slaBreaches).toBe(1);
  });

  it("reports openEscalations as 0", async () => {
    const findMany = vi.fn(async () => []);
    const prisma = { booking: { findMany } } as unknown as PrismaClient;
    const result = await createPrismaManagerDashboardRepo(prisma).getZoneDashboard(params);
    expect(result.openEscalations).toBe(0);
  });

  describe("listRoutableJobs", () => {
    it("queries only ASSIGNED jobs in the zone and slot range", async () => {
      const findMany = vi.fn(async () => []);
      const prisma = { booking: { findMany } } as unknown as PrismaClient;

      await createPrismaManagerDashboardRepo(prisma).listRoutableJobs({
        zoneId: params.zoneId,
        rangeStartIso: params.rangeStartIso,
        rangeEndIso: params.rangeEndIso,
      });

      expect(findMany).toHaveBeenCalledWith({
        where: {
          address: { zoneId: params.zoneId },
          slotStartsAt: { gte: new Date(params.rangeStartIso), lt: new Date(params.rangeEndIso) },
          job: { is: { status: "ASSIGNED" } },
        },
        select: {
          address: { select: { lat: true, lng: true } },
          serviceItem: { select: { durationMinutes: true } },
          job: { select: { id: true } },
        },
      });
    });

    it("maps each row to a RoutableJob", async () => {
      const findMany = vi.fn(async () => [
        { address: { lat: 12.9, lng: 77.6 }, serviceItem: { durationMinutes: 60 }, job: { id: "j1" } },
      ]);
      const prisma = { booking: { findMany } } as unknown as PrismaClient;

      const jobs = await createPrismaManagerDashboardRepo(prisma).listRoutableJobs({
        zoneId: params.zoneId,
        rangeStartIso: params.rangeStartIso,
        rangeEndIso: params.rangeEndIso,
      });

      expect(jobs).toEqual([{ jobId: "j1", addressGeo: { lat: 12.9, lng: 77.6 }, durationMinutes: 60 }]);
    });
  });
});
