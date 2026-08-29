import { describe, it, expect } from "vitest";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryManagerDashboardRepo,
  type ManagerDashboardBookingSeed,
  createInMemoryPerformanceRepo,
  createInMemoryReviewRepo,
  createInMemoryZoneRepo,
  createInMemoryShiftRepo,
  createInMemorySchedulingRepo,
  type InMemorySchedulingSeed,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const ZONE = "zone_koramangala";
const OTHER_ZONE = "zone_indiranagar";
const MANAGER = "u_manager";
const NOW = Date.parse("2026-08-27T04:00:00Z"); // ~09:30 IST

const booking = (over: Partial<ManagerDashboardBookingSeed> = {}): ManagerDashboardBookingSeed => ({
  bookingId: "bk_1",
  zoneId: ZONE,
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  ...over,
});

function caller(opts: {
  seed?: ManagerDashboardBookingSeed[];
  role?: "manager" | "customer";
  zoneIds?: string[];
  scheduling?: InMemorySchedulingSeed;
} = {}) {
  return createCaller(
    makeTestContext({
      principal: { userId: MANAGER, role: opts.role ?? "manager", zoneIds: opts.zoneIds ?? [ZONE] },
      repos: makeTestRepos({
        managerDashboard: createInMemoryManagerDashboardRepo(opts.seed ?? []),
        scheduling: createInMemorySchedulingRepo(opts.scheduling ?? {}),
      }),
      now: () => NOW,
    })
  );
}

describe("manager.dashboard", () => {
  it("counts today's bookings, in-progress jobs, and completed vs pending", async () => {
    const result = await caller({
      seed: [
        booking({ bookingId: "b1", jobStatus: "IN_PROGRESS" }),
        booking({ bookingId: "b2", jobStatus: "COMPLETED" }),
        booking({ bookingId: "b3", jobStatus: "ASSIGNED" }),
        booking({ bookingId: "b4" }), // no job yet
      ],
    }).manager.dashboard({ zoneId: ZONE });

    expect(result.bookingsToday).toBe(4);
    expect(result.jobsInProgress).toBe(1);
    expect(result.completedToday).toBe(1);
    expect(result.pendingToday).toBe(3);
  });

  it("also counts ADDITIONAL_WORK as in-progress", async () => {
    const result = await caller({
      seed: [booking({ jobStatus: "ADDITIONAL_WORK" })],
    }).manager.dashboard({ zoneId: ZONE });
    expect(result.jobsInProgress).toBe(1);
  });

  it("(CITY-2) resolves 'today' using the zone's own scheduling override, not the platform default", async () => {
    // NOW = 2026-08-27T04:00:00Z. Under the IST default (+330), local time is
    // 09:30 on 2026-08-27 — "today" is Aug 27. Under a -270 (-4:30) override,
    // local time is 2026-08-26T23:30 — "today" is Aug 26 instead, a window
    // this booking (placed mid-day on Aug 26 UTC) falls inside, but the IST
    // default's Aug-27 window (which starts at 2026-08-26T18:30Z) does not.
    const result = await caller({
      seed: [booking({ bookingId: "b1", slotStartsAt: "2026-08-26T12:00:00Z" })],
      scheduling: { schedulingConfigByZone: { [ZONE]: { utcOffsetMinutes: -270 } } },
    }).manager.dashboard({ zoneId: ZONE });
    expect(result.bookingsToday).toBe(1);

    const withoutOverride = await caller({
      seed: [booking({ bookingId: "b1", slotStartsAt: "2026-08-26T12:00:00Z" })],
    }).manager.dashboard({ zoneId: ZONE });
    expect(withoutOverride.bookingsToday).toBe(0);
  });

  it("excludes bookings outside today's range", async () => {
    const result = await caller({
      seed: [
        booking({ bookingId: "yesterday", slotStartsAt: "2026-08-26T09:00:00+05:30" }),
        booking({ bookingId: "today", slotStartsAt: "2026-08-27T09:00:00+05:30" }),
        booking({ bookingId: "tomorrow", slotStartsAt: "2026-08-28T09:00:00+05:30" }),
      ],
    }).manager.dashboard({ zoneId: ZONE });
    expect(result.bookingsToday).toBe(1);
  });

  it("excludes bookings in a different zone", async () => {
    const result = await caller({
      seed: [booking({ zoneId: OTHER_ZONE })],
    }).manager.dashboard({ zoneId: ZONE });
    expect(result.bookingsToday).toBe(0);
  });

  it("flags an SLA breach for a worker who arrived more than the grace period late", async () => {
    const result = await caller({
      seed: [
        // slot 09:00 IST = 03:30Z; arrived 20 min late (grace is 15 min).
        booking({ bookingId: "late", arrivedAt: "2026-08-27T03:50:00Z" }),
        // arrived 5 min late — within grace, not a breach.
        booking({ bookingId: "on_time", arrivedAt: "2026-08-27T03:35:00Z" }),
      ],
    }).manager.dashboard({ zoneId: ZONE });
    expect(result.slaBreaches).toBe(1);
  });

  it("flags an SLA breach for a booking still not arrived past the grace period, using the server clock", async () => {
    // NOW is 04:00Z; slot 09:00 IST (03:30Z) + 15min grace = 03:45Z — already past.
    const result = await caller({ seed: [booking({ bookingId: "still_waiting" })] }).manager.dashboard({
      zoneId: ZONE,
    });
    expect(result.slaBreaches).toBe(1);
  });

  it("does not flag a booking whose slot hasn't reached the grace threshold yet", async () => {
    const result = await caller({
      seed: [booking({ bookingId: "later_today", slotStartsAt: "2026-08-27T10:00:00+05:30" })],
    }).manager.dashboard({ zoneId: ZONE });
    expect(result.slaBreaches).toBe(0);
  });

  it("reports openEscalations as 0 — no complaint/rating model exists yet", async () => {
    const result = await caller({ seed: [booking()] }).manager.dashboard({ zoneId: ZONE });
    expect(result.openEscalations).toBe(0);
  });

  it("is FORBIDDEN for a manager requesting a zone outside their own zoneIds", async () => {
    await expect(
      caller({ zoneIds: [OTHER_ZONE] }).manager.dashboard({ zoneId: ZONE })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is FORBIDDEN for a non-manager principal", async () => {
    await expect(caller({ role: "customer" }).manager.dashboard({ zoneId: ZONE })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.manager.dashboard({ zoneId: ZONE })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("returns NOT_IMPLEMENTED when repositories are not configured", async () => {
    const anon = createCaller(
      makeTestContext({ principal: { userId: MANAGER, role: "manager", zoneIds: [ZONE] } })
    );
    await expect(anon.manager.dashboard({ zoneId: ZONE })).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
  });
});

describe("manager.jobBoard", () => {
  it("returns one card per dispatched job, omitting bookings with no job yet", async () => {
    const result = await caller({
      seed: [
        booking({
          bookingId: "b1",
          jobStatus: "IN_PROGRESS",
          jobId: "job_1",
          workerId: "u_worker",
          workerName: "Asha Rao",
          vehicleMakeModel: "BMW X5",
        }),
        booking({ bookingId: "b2" }), // no job yet — excluded
      ],
    }).manager.jobBoard({ zoneId: ZONE });

    expect(result).toEqual([
      {
        jobId: "job_1",
        bookingId: "b1",
        status: "IN_PROGRESS",
        workerId: "u_worker",
        workerName: "Asha Rao",
        vehicleMakeModel: "BMW X5",
        slotStartsAt: "2026-08-27T09:00:00+05:30",
      },
    ]);
  });

  it("excludes cards outside today's range or a different zone", async () => {
    const result = await caller({
      seed: [
        booking({ bookingId: "b1", jobId: "job_1", jobStatus: "ASSIGNED", slotStartsAt: "2026-08-26T09:00:00+05:30" }),
        booking({ bookingId: "b2", jobId: "job_2", jobStatus: "ASSIGNED", zoneId: OTHER_ZONE }),
      ],
    }).manager.jobBoard({ zoneId: ZONE });
    expect(result).toEqual([]);
  });

  it("is FORBIDDEN for a zone outside the manager's own zones", async () => {
    await expect(
      caller({ zoneIds: [OTHER_ZONE] }).manager.jobBoard({ zoneId: ZONE })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.manager.jobBoard({ zoneId: ZONE })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("manager.workerPerformance", () => {
  const WORKER = "u_worker";
  const RANGE = { from: "2026-08-01T00:00:00+05:30", to: "2026-09-01T00:00:00+05:30" };

  function perfCaller(opts: {
    jobs?: Parameters<typeof createInMemoryPerformanceRepo>[0];
    requests?: Parameters<typeof createInMemoryPerformanceRepo>[1];
    reviews?: Parameters<typeof createInMemoryReviewRepo>[0];
  } = {}) {
    return createCaller(
      makeTestContext({
        principal: { userId: MANAGER, role: "manager", zoneIds: [ZONE] },
        repos: makeTestRepos({
          performance: createInMemoryPerformanceRepo(opts.jobs ?? [], opts.requests ?? []),
          review: createInMemoryReviewRepo(opts.reviews ?? []),
        }),
      })
    );
  }

  it("rolls up jobs completed, punctuality, upsell conversion, and rating", async () => {
    const api = perfCaller({
      jobs: [
        {
          workerId: WORKER,
          status: "COMPLETED",
          completedAtIso: "2026-08-15T12:00:00+05:30",
          arrivedAtIso: "2026-08-15T09:05:00+05:30", // 5 min late, within grace
          slotStartsAtIso: "2026-08-15T09:00:00+05:30",
        },
        {
          workerId: WORKER,
          status: "COMPLETED",
          completedAtIso: "2026-08-16T12:00:00+05:30",
          arrivedAtIso: "2026-08-16T09:30:00+05:30", // 30 min late, outside grace
          slotStartsAtIso: "2026-08-16T09:00:00+05:30",
        },
      ],
      requests: [
        { workerId: WORKER, createdAtIso: "2026-08-15T10:00:00+05:30", status: "APPROVED" },
        { workerId: WORKER, createdAtIso: "2026-08-16T10:00:00+05:30", status: "DECLINED" },
      ],
      reviews: [
        { id: "r1", bookingId: "b1", workerId: WORKER, customerId: "c1", rating: 5, tags: [], createdAt: "2026-08-15T00:00:00Z" },
        { id: "r2", bookingId: "b2", workerId: WORKER, customerId: "c2", rating: 3, tags: [], createdAt: "2026-08-16T00:00:00Z" },
      ],
    });

    const result = await api.manager.workerPerformance({ workerId: WORKER, ...RANGE });
    expect(result).toMatchObject({
      jobsCompleted: 2,
      punctualityPct: 50,
      upsellConversionPct: 50,
      averageRating: 4,
      reviewCount: 2,
    });
  });

  it("zeroes out metrics for a worker with no activity in range, without NaN", async () => {
    const api = perfCaller();
    const result = await api.manager.workerPerformance({ workerId: WORKER, ...RANGE });
    expect(result).toEqual({
      workerId: WORKER,
      jobsCompleted: 0,
      punctualityPct: 0,
      upsellConversionPct: 0,
      averageRating: 0,
      reviewCount: 0,
    });
  });

  it("excludes jobs completed outside the requested range", async () => {
    const api = perfCaller({
      jobs: [
        {
          workerId: WORKER,
          status: "COMPLETED",
          completedAtIso: "2025-01-01T12:00:00+05:30",
          arrivedAtIso: "2025-01-01T09:00:00+05:30",
          slotStartsAtIso: "2025-01-01T09:00:00+05:30",
        },
      ],
    });
    const result = await api.manager.workerPerformance({ workerId: WORKER, ...RANGE });
    expect(result.jobsCompleted).toBe(0);
  });

  it("rejects to <= from", async () => {
    await expect(
      perfCaller().manager.workerPerformance({ workerId: WORKER, from: RANGE.to, to: RANGE.from })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is FORBIDDEN for a non-manager principal", async () => {
    const anon = createCaller(
      makeTestContext({ principal: { userId: "u_cust", role: "customer", zoneIds: [] }, repos: makeTestRepos() })
    );
    await expect(anon.manager.workerPerformance({ workerId: WORKER, ...RANGE })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("manager.routePlan", () => {
  function routeCaller(opts: {
    seed?: ManagerDashboardBookingSeed[];
    shifts?: Parameters<typeof createInMemoryShiftRepo>[0];
    managerZones?: string[];
  } = {}) {
    return createCaller(
      makeTestContext({
        principal: { userId: MANAGER, role: "manager", zoneIds: opts.managerZones ?? [ZONE] },
        repos: makeTestRepos({
          managerDashboard: createInMemoryManagerDashboardRepo(opts.seed ?? []),
          zone: createInMemoryZoneRepo([{ id: ZONE, active: true, geofence: [], hubId: "hub_1" }]),
          shift: createInMemoryShiftRepo(opts.shifts ?? []),
        }),
        now: () => NOW,
      })
    );
  }

  const onShift = (workerId: string, geo: { lat: number; lng: number }) => ({
    id: `shift_${workerId}`,
    workerId,
    hubId: "hub_1",
    geo,
    selfieStorageKey: "x",
    checkedInAt: "2026-08-27T02:00:00Z",
    createdAt: "2026-08-27T02:00:00Z",
  });

  it("clusters today's ASSIGNED jobs across on-shift workers in the zone", async () => {
    const result = await routeCaller({
      seed: [
        booking({
          bookingId: "b1",
          jobId: "j1",
          jobStatus: "ASSIGNED",
          addressGeo: { lat: 12.9, lng: 77.6 },
          durationMinutes: 60,
        }),
      ],
      shifts: [onShift("u_worker", { lat: 12.9, lng: 77.6 })],
    }).manager.routePlan({ zoneId: ZONE });

    expect(result).toEqual([{ workerId: "u_worker", jobIds: ["j1"], totalDurationMinutes: 60 }]);
  });

  it("excludes jobs outside the requested date, in another zone, or not yet ASSIGNED", async () => {
    const result = await routeCaller({
      seed: [
        booking({ bookingId: "b1", jobId: "j1", jobStatus: "IN_PROGRESS", addressGeo: { lat: 12.9, lng: 77.6 }, durationMinutes: 60 }),
        booking({ bookingId: "b2", jobId: "j2", jobStatus: "ASSIGNED", zoneId: OTHER_ZONE, addressGeo: { lat: 12.9, lng: 77.6 }, durationMinutes: 60 }),
        booking({
          bookingId: "b3",
          jobId: "j3",
          jobStatus: "ASSIGNED",
          slotStartsAt: "2026-08-28T09:00:00+05:30",
          addressGeo: { lat: 12.9, lng: 77.6 },
          durationMinutes: 60,
        }),
      ],
      shifts: [onShift("u_worker", { lat: 12.9, lng: 77.6 })],
    }).manager.routePlan({ zoneId: ZONE, date: "2026-08-27" });

    expect(result).toEqual([{ workerId: "u_worker", jobIds: [], totalDurationMinutes: 0 }]);
  });

  it("excludes a worker who has no open shift today", async () => {
    const result = await routeCaller({
      seed: [
        booking({ bookingId: "b1", jobId: "j1", jobStatus: "ASSIGNED", addressGeo: { lat: 12.9, lng: 77.6 }, durationMinutes: 60 }),
      ],
      shifts: [{ ...onShift("u_worker", { lat: 12.9, lng: 77.6 }), checkedOutAt: "2026-08-27T03:00:00Z" }],
    }).manager.routePlan({ zoneId: ZONE });

    expect(result).toEqual([]);
  });

  it("is PRECONDITION_FAILED when the zone has no hub configured", async () => {
    const api = createCaller(
      makeTestContext({
        principal: { userId: MANAGER, role: "manager", zoneIds: [ZONE] },
        repos: makeTestRepos({
          zone: createInMemoryZoneRepo([{ id: ZONE, active: true, geofence: [] }]),
        }),
      })
    );
    await expect(api.manager.routePlan({ zoneId: ZONE })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is FORBIDDEN for a zone outside the manager's own zones", async () => {
    await expect(
      routeCaller({ managerZones: [OTHER_ZONE] }).manager.routePlan({ zoneId: ZONE })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
