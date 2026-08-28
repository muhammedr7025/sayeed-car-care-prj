import { describe, it, expect } from "vitest";
import type { Booking, User } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryBookingRepo,
  createInMemoryAddressRepo,
  createInMemoryUserRepo,
  createInMemoryJobRepo,
  createInMemoryZoneRepo,
  createInMemoryShiftRepo,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const ZONE = "zone_koramangala";
const OTHER_ZONE = "zone_indiranagar";
const MANAGER = "u_manager";

const worker: User = {
  id: "u_worker",
  role: "worker",
  fullName: "Asha Rao",
  phone: "+919886100000",
  zoneIds: [],
  verified: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: "u_cust",
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  slotEndsAt: "2026-08-27T12:00:00+05:30",
  status: "CONFIRMED",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
  ...over,
});

function caller(opts: {
  booking?: Booking;
  addressZoneId?: string | null;
  managerZones?: string[];
  users?: User[];
  jobSeed?: Parameters<typeof createInMemoryJobRepo>[0];
} = {}) {
  const jobRepo = createInMemoryJobRepo(opts.jobSeed ?? []);
  const bookingRepo = createInMemoryBookingRepo([opts.booking ?? booking()]);
  const api = createCaller(
    makeTestContext({
      principal: { userId: MANAGER, role: "manager", zoneIds: opts.managerZones ?? [ZONE] },
      repos: makeTestRepos({
        booking: bookingRepo,
        job: jobRepo,
        user: createInMemoryUserRepo(opts.users ?? [worker]),
        address: createInMemoryAddressRepo([
          { id: "addr_1", ownerId: "u_cust", zoneId: opts.addressZoneId === undefined ? ZONE : opts.addressZoneId },
        ]),
      }),
    })
  );
  return { api, jobRepo, bookingRepo };
}

describe("dispatch.assign", () => {
  it("creates the job (ASSIGNED, workerId set) and moves the booking to WORKER_ASSIGNED", async () => {
    const { api, bookingRepo } = caller();
    const job = await api.dispatch.assign({ bookingId: "bk_1", workerId: "u_worker" });

    expect(job.workerId).toBe("u_worker");
    expect(job.status).toBe("ASSIGNED");
    expect((await bookingRepo.getById("bk_1"))?.status).toBe("WORKER_ASSIGNED");
  });

  it("is FORBIDDEN when the booking's zone is outside the manager's zones", async () => {
    await expect(
      caller({ managerZones: [OTHER_ZONE] }).api.dispatch.assign({ bookingId: "bk_1", workerId: "u_worker" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is BAD_REQUEST when the target user is not a worker", async () => {
    await expect(
      caller({ users: [{ ...worker, role: "customer" }] }).api.dispatch.assign({
        bookingId: "bk_1",
        workerId: "u_worker",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is PRECONDITION_FAILED for a booking that isn't CONFIRMED or WORKER_ASSIGNED", async () => {
    await expect(
      caller({ booking: booking({ status: "DRAFT" }) }).api.dispatch.assign({
        bookingId: "bk_1",
        workerId: "u_worker",
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is FORBIDDEN for a non-manager principal", async () => {
    const { api } = caller();
    const asCustomer = createCaller(
      makeTestContext({
        principal: { userId: "u_cust", role: "customer", zoneIds: [] },
        repos: makeTestRepos(),
      })
    );
    void api;
    await expect(
      asCustomer.dispatch.assign({ bookingId: "bk_1", workerId: "u_worker" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("dispatch.reassign", () => {
  it("repoints an existing job to a new worker, keeping its status", async () => {
    const { api } = caller({
      booking: booking({ status: "WORKER_ASSIGNED" }),
      jobSeed: [
        {
          jobId: "job_1",
          bookingId: "bk_1",
          workerId: "u_old",
          status: "EN_ROUTE",
          slotStartsAt: "2026-08-27T09:00:00+05:30",
          customerDisplayName: "",
          customerPhone: "",
          vehicleSegment: "SUV",
          vehicleMakeModel: "",
          addressLine: "",
          addressGeo: { lat: 0, lng: 0 },
          serviceItemId: "svc",
        },
      ],
    });
    const job = await api.dispatch.reassign({ bookingId: "bk_1", workerId: "u_worker" });
    expect(job.workerId).toBe("u_worker");
    expect(job.status).toBe("EN_ROUTE");
  });

  it("is NOT_FOUND when there is no job to reassign yet", async () => {
    await expect(
      caller().api.dispatch.reassign({ bookingId: "bk_1", workerId: "u_worker" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("dispatch.zoneRoster", () => {
  function rosterCaller(opts: { managerZones?: string[] } = {}) {
    return createCaller(
      makeTestContext({
        principal: { userId: MANAGER, role: "manager", zoneIds: opts.managerZones ?? [ZONE] },
        repos: makeTestRepos({
          zone: createInMemoryZoneRepo([{ id: ZONE, active: true, geofence: [], hubId: "hub_1" }]),
          shift: createInMemoryShiftRepo([
            {
              id: "shift_1",
              workerId: "u_worker",
              hubId: "hub_1",
              geo: { lat: 12.9, lng: 77.6 },
              selfieStorageKey: "x",
              checkedInAt: "2026-08-27T02:00:00Z",
              createdAt: "2026-08-27T02:00:00Z",
            },
          ]),
          user: createInMemoryUserRepo([worker]),
        }),
      })
    );
  }

  it("lists the workers who've had a shift at the zone's hub", async () => {
    const roster = await rosterCaller().dispatch.zoneRoster({ zoneId: ZONE });
    expect(roster).toEqual([{ workerId: "u_worker", fullName: "Asha Rao" }]);
  });

  it("is FORBIDDEN for a zone outside the manager's own zones", async () => {
    await expect(
      rosterCaller({ managerZones: [OTHER_ZONE] }).dispatch.zoneRoster({ zoneId: ZONE })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
