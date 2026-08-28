import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaJobRepo } from "./job-repo";

function jobRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: "job_1",
    bookingId: "bk_1",
    workerId: "u_worker",
    status: "ASSIGNED",
    booking: {
      serviceItemId: "svc_premium_wash",
      slotStartsAt: new Date("2026-08-27T03:30:00.000Z"),
      customer: { fullName: "Priya Sharma", phone: "+919886124821" },
      vehicle: { segment: "SUV", make: "Toyota", model: "Fortuner", plate: "KA01AB1234" },
      address: { line: "Prestige Lakeside Habitat", lat: 12.9716, lng: 77.5946 },
    },
    ...over,
  };
}

describe("createPrismaJobRepo", () => {
  it("joins booking/customer/vehicle/address into a JobQueueEntry", async () => {
    const findMany = vi.fn(async () => [jobRow()]);
    const prisma = { job: { findMany } } as unknown as PrismaClient;

    const [entry] = await createPrismaJobRepo(prisma).listQueueForWorker(
      "u_worker",
      "2026-08-27T00:00:00+05:30",
      "2026-08-28T00:00:00+05:30"
    );

    expect(entry).toEqual({
      jobId: "job_1",
      bookingId: "bk_1",
      workerId: "u_worker",
      status: "ASSIGNED",
      slotStartsAt: "2026-08-27T03:30:00.000Z",
      customerDisplayName: "Priya Sharma",
      customerPhone: "+919886124821",
      vehicleSegment: "SUV",
      vehicleMakeModel: "Toyota Fortuner",
      vehiclePlate: "KA01AB1234",
      addressLine: "Prestige Lakeside Habitat",
      addressGeo: { lat: 12.9716, lng: 77.5946 },
      serviceItemId: "svc_premium_wash",
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workerId: "u_worker",
          booking: {
            slotStartsAt: {
              gte: new Date("2026-08-27T00:00:00+05:30"),
              lt: new Date("2026-08-28T00:00:00+05:30"),
            },
          },
        },
        orderBy: { booking: { slotStartsAt: "asc" } },
      })
    );
  });

  it("omits vehiclePlate when the vehicle has none", async () => {
    const row = jobRow();
    (row.booking.vehicle as { plate: string | null }).plate = null;
    const prisma = { job: { findMany: vi.fn(async () => [row]) } } as unknown as PrismaClient;

    const [entry] = await createPrismaJobRepo(prisma).listQueueForWorker("u_worker", "a", "b");
    expect(entry).not.toHaveProperty("vehiclePlate");
  });

  it("includes startedAt/durationMinutes in the queue entry once set", async () => {
    const row = { ...jobRow(), startedAt: new Date("2026-08-27T10:00:00.000Z"), durationMinutes: 33 };
    const prisma = { job: { findMany: vi.fn(async () => [row]) } } as unknown as PrismaClient;

    const [entry] = await createPrismaJobRepo(prisma).listQueueForWorker("u_worker", "a", "b");
    expect(entry).toMatchObject({ startedAt: "2026-08-27T10:00:00.000Z", durationMinutes: 33 });
  });

  it("returns an empty list when the worker has no jobs in range", async () => {
    const prisma = { job: { findMany: vi.fn(async () => []) } } as unknown as PrismaClient;
    expect(await createPrismaJobRepo(prisma).listQueueForWorker("u_worker", "a", "b")).toEqual([]);
  });

  it("getStatusByBookingId returns the job's status when a Job exists", async () => {
    const findUnique = vi.fn(async () => ({ status: "IN_PROGRESS" }));
    const prisma = { job: { findUnique } } as unknown as PrismaClient;

    expect(await createPrismaJobRepo(prisma).getStatusByBookingId("bk_1")).toBe("IN_PROGRESS");
    expect(findUnique).toHaveBeenCalledWith({ where: { bookingId: "bk_1" }, select: { status: true } });
  });

  it("getStatusByBookingId returns null when no Job has been created for the booking yet", async () => {
    const prisma = { job: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaJobRepo(prisma).getStatusByBookingId("bk_1")).toBeNull();
  });

  it("getByBookingId returns the full JobDetail (TRK-2)", async () => {
    const row = {
      ...jobRow(),
      booking: { serviceItemId: "svc_premium_wash", address: { line: "L", lat: 1, lng: 2 } },
    };
    const findUnique = vi.fn(async () => row);
    const prisma = { job: { findUnique } } as unknown as PrismaClient;

    const detail = await createPrismaJobRepo(prisma).getByBookingId("bk_1");

    expect(detail).toMatchObject({ id: "job_1", bookingId: "bk_1", status: "ASSIGNED" });
    expect(findUnique).toHaveBeenCalledWith({
      where: { bookingId: "bk_1" },
      include: { booking: { include: { address: true } } },
    });
  });

  it("getByBookingId returns null when no Job has been created for the booking yet", async () => {
    const prisma = { job: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaJobRepo(prisma).getByBookingId("bk_1")).toBeNull();
  });

  it("getById returns a JobDetail joined with the booking's address", async () => {
    const row = {
      ...jobRow(),
      startedAt: null,
      durationMinutes: null,
      booking: {
        serviceItemId: "svc_premium_wash",
        address: { line: "Prestige Lakeside Habitat", lat: 12.9716, lng: 77.5946 },
      },
    };
    const findUnique = vi.fn(async () => row);
    const prisma = { job: { findUnique } } as unknown as PrismaClient;

    const detail = await createPrismaJobRepo(prisma).getById("job_1");

    expect(detail).toEqual({
      id: "job_1",
      bookingId: "bk_1",
      workerId: "u_worker",
      status: "ASSIGNED",
      addressGeo: { lat: 12.9716, lng: 77.5946 },
      addressLine: "Prestige Lakeside Habitat",
      serviceItemId: "svc_premium_wash",
      startedAt: null,
      durationMinutes: null,
      signedOffAt: null,
      lastKnownGeo: null,
      lastLocationAt: null,
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: "job_1" },
      include: { booking: { include: { address: true } } },
    });
  });

  it("getById maps a set startedAt/durationMinutes", async () => {
    const row = {
      ...jobRow(),
      status: "IN_PROGRESS",
      startedAt: new Date("2026-08-27T10:00:00.000Z"),
      durationMinutes: 33,
      booking: {
        serviceItemId: "svc_premium_wash",
        address: { line: "L", lat: 1, lng: 2 },
      },
    };
    const prisma = { job: { findUnique: vi.fn(async () => row) } } as unknown as PrismaClient;

    const detail = await createPrismaJobRepo(prisma).getById("job_1");
    expect(detail).toMatchObject({ startedAt: "2026-08-27T10:00:00.000Z", durationMinutes: 33 });
  });

  it("getById returns null for an unknown job", async () => {
    const prisma = { job: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaJobRepo(prisma).getById("nope")).toBeNull();
  });

  it("setStatus sets the matching timestamp column for each status", async () => {
    const cases: Array<[string, string]> = [
      ["EN_ROUTE", "enRouteAt"],
      ["ARRIVED", "arrivedAt"],
      ["IN_PROGRESS", "startedAt"],
      ["COMPLETED", "completedAt"],
    ];
    for (const [status, field] of cases) {
      const update = vi.fn(async () => ({
        ...jobRow(),
        status,
        booking: { address: { line: "L", lat: 1, lng: 2 } },
      }));
      const prisma = { job: { update } } as unknown as PrismaClient;

      await createPrismaJobRepo(prisma).setStatus("job_1", status as never, "2026-08-27T04:10:00.000Z");

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "job_1" },
          data: { status, [field]: new Date("2026-08-27T04:10:00.000Z") },
        })
      );
    }
  });

  it("setStatus doesn't set a timestamp for a status without one (ASSIGNED)", async () => {
    const update = vi.fn(async () => ({ ...jobRow(), booking: { address: { line: "L", lat: 1, lng: 2 } } }));
    const prisma = { job: { update } } as unknown as PrismaClient;

    await createPrismaJobRepo(prisma).setStatus("job_1", "ASSIGNED", "2026-08-27T04:10:00.000Z");

    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "ASSIGNED" } }));
  });

  it("setDurationMinutes persists the checklist timer's result (JOB-4)", async () => {
    const update = vi.fn(async () => ({
      ...jobRow(),
      status: "IN_PROGRESS",
      durationMinutes: 33,
      booking: { serviceItemId: "svc_premium_wash", address: { line: "L", lat: 1, lng: 2 } },
    }));
    const prisma = { job: { update } } as unknown as PrismaClient;

    const detail = await createPrismaJobRepo(prisma).setDurationMinutes("job_1", 33);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "job_1" }, data: { durationMinutes: 33 } })
    );
    expect(detail.durationMinutes).toBe(33);
  });

  it("recordSignOff persists the method, timestamp, and an optional storage key (JOB-5)", async () => {
    const update = vi.fn(async () => ({
      ...jobRow(),
      status: "IN_PROGRESS",
      signedOffAt: new Date("2026-08-27T05:10:00.000Z"),
      booking: { serviceItemId: "svc_premium_wash", address: { line: "L", lat: 1, lng: 2 } },
    }));
    const prisma = { job: { update } } as unknown as PrismaClient;

    const detail = await createPrismaJobRepo(prisma).recordSignOff(
      "job_1",
      "SIGNATURE",
      "2026-08-27T05:10:00.000Z",
      "signatures/job_1.png"
    );

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "job_1" },
        data: {
          signOffMethod: "SIGNATURE",
          signedOffAt: new Date("2026-08-27T05:10:00.000Z"),
          signOffStorageKey: "signatures/job_1.png",
        },
      })
    );
    expect(detail.signedOffAt).toBe("2026-08-27T05:10:00.000Z");
  });

  it("recordSignOff omits the storage key for an OTP sign-off", async () => {
    const update = vi.fn(async () => ({
      ...jobRow(),
      signedOffAt: new Date("2026-08-27T05:10:00.000Z"),
      booking: { serviceItemId: "svc_premium_wash", address: { line: "L", lat: 1, lng: 2 } },
    }));
    const prisma = { job: { update } } as unknown as PrismaClient;

    await createPrismaJobRepo(prisma).recordSignOff("job_1", "OTP", "2026-08-27T05:10:00.000Z");

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { signOffMethod: "OTP", signedOffAt: new Date("2026-08-27T05:10:00.000Z") },
      })
    );
  });

  it("getCustomerPhoneForSignOffOtp returns the raw phone for internal OTP dispatch only", async () => {
    const findUnique = vi.fn(async () => ({ booking: { customer: { phone: "+919886124821" } } }));
    const prisma = { job: { findUnique } } as unknown as PrismaClient;

    const phone = await createPrismaJobRepo(prisma).getCustomerPhoneForSignOffOtp("job_1");

    expect(phone).toBe("+919886124821");
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: "job_1" },
      select: { booking: { select: { customer: { select: { phone: true } } } } },
    });
  });

  it("getCustomerPhoneForSignOffOtp returns null for an unknown job", async () => {
    const prisma = { job: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaJobRepo(prisma).getCustomerPhoneForSignOffOtp("nope")).toBeNull();
  });
});
