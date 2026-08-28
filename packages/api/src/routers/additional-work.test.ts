import { describe, it, expect } from "vitest";
import type { Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import type { UpsellItem } from "@sayyed/types";
import {
  createInMemoryJobRepo,
  createInMemoryBookingRepo,
  createInMemoryAddressRepo,
  createInMemoryAdditionalWorkRepo,
  createInMemoryUpsellRepo,
  createInMemoryNotificationRepo,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const WORKER = "u_worker";
const CUSTOMER = "u_cust";
const MANAGER = "u_manager";
const ZONE = "zone_1";
const NOW = Date.parse("2026-08-27T10:00:00Z");

const booking: Booking = {
  id: "bk_1",
  customerId: CUSTOMER,
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  slotEndsAt: "2026-08-27T12:00:00+05:30",
  status: "IN_SERVICE",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
};

const jobEntry = (over: Record<string, unknown> = {}) => ({
  jobId: "job_1",
  bookingId: "bk_1",
  workerId: WORKER,
  status: "IN_PROGRESS" as const,
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  customerDisplayName: "",
  customerPhone: "",
  vehicleSegment: "SUV" as const,
  vehicleMakeModel: "",
  addressLine: "",
  addressGeo: { lat: 0, lng: 0 },
  serviceItemId: "svc",
  ...over,
});

function makeApis(over: {
  jobStatus?: string;
  managerZones?: string[];
  upsellSeed?: UpsellItem[];
  notification?: ReturnType<typeof createInMemoryNotificationRepo>;
} = {}) {
  const jobRepo = createInMemoryJobRepo([jobEntry({ status: over.jobStatus ?? "IN_PROGRESS" })]);
  const awRepo = createInMemoryAdditionalWorkRepo();
  const repos = makeTestRepos({
    job: jobRepo,
    additionalWork: awRepo,
    booking: createInMemoryBookingRepo([booking]),
    address: createInMemoryAddressRepo([{ id: "addr_1", ownerId: CUSTOMER, zoneId: ZONE }]),
    upsell: createInMemoryUpsellRepo(over.upsellSeed ?? []),
    ...(over.notification ? { notification: over.notification } : {}),
  });
  const worker = createCaller(makeTestContext({ principal: { userId: WORKER, role: "worker", zoneIds: [] }, now: () => NOW, repos }));
  const customer = createCaller(makeTestContext({ principal: { userId: CUSTOMER, role: "customer", zoneIds: [] }, now: () => NOW, repos }));
  const manager = createCaller(
    makeTestContext({ principal: { userId: MANAGER, role: "manager", zoneIds: over.managerZones ?? [ZONE] }, now: () => NOW, repos })
  );
  return { worker, customer, manager, jobRepo, awRepo, repos };
}

describe("additionalWork.upsellCatalog", () => {
  it("returns only active upsell items", async () => {
    const active: UpsellItem = {
      id: "up_1",
      name: "Ceramic spot treatment",
      description: "",
      minPricePaise: 50_000,
      maxPricePaise: 150_000,
      active: true,
      createdAt: "2026-08-01T00:00:00Z",
    };
    const { worker } = makeApis({ upsellSeed: [active, { ...active, id: "up_2", active: false }] });
    expect((await worker.additionalWork.upsellCatalog()).map((i) => i.id)).toEqual(["up_1"]);
  });
});

describe("additionalWork.raise", () => {
  it("creates a PENDING request and moves the job to ADDITIONAL_WORK", async () => {
    const { worker, jobRepo } = makeApis();
    const req = await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "clay_bar", quotedPricePaise: 50_000 });
    expect(req.status).toBe("PENDING");
    expect(req.requiresManagerApproval).toBe(false);
    expect((await jobRepo.getById("job_1"))?.status).toBe("ADDITIONAL_WORK");
  });

  it("flags an over-threshold custom quote as requiresManagerApproval", async () => {
    const { worker } = makeApis();
    const req = await worker.additionalWork.raise({
      jobId: "job_1",
      customDescription: "Deep scratch respray, rear door",
      quotedPricePaise: 300_000,
    });
    expect(req.requiresManagerApproval).toBe(true);
  });

  const ceramicSpot: UpsellItem = {
    id: "up_1",
    name: "Ceramic spot treatment",
    description: "",
    minPricePaise: 50_000,
    maxPricePaise: 150_000,
    active: true,
    createdAt: "2026-08-01T00:00:00Z",
  };

  it("ADM-3: auto-approves an upsell-item quote inside its price band", async () => {
    const { worker } = makeApis({ upsellSeed: [ceramicSpot] });
    const req = await worker.additionalWork.raise({ jobId: "job_1", upsellItemId: "up_1", quotedPricePaise: 100_000 });
    expect(req.requiresManagerApproval).toBe(false);
    expect(req.upsellItemId).toBe("up_1");
  });

  it("ADM-3: requires manager approval for an upsell-item quote above its band", async () => {
    const { worker } = makeApis({ upsellSeed: [ceramicSpot] });
    const req = await worker.additionalWork.raise({ jobId: "job_1", upsellItemId: "up_1", quotedPricePaise: 200_000 });
    expect(req.requiresManagerApproval).toBe(true);
  });

  it("ADM-3: requires manager approval for an upsell-item quote below its band", async () => {
    const { worker } = makeApis({ upsellSeed: [ceramicSpot] });
    const req = await worker.additionalWork.raise({ jobId: "job_1", upsellItemId: "up_1", quotedPricePaise: 10_000 });
    expect(req.requiresManagerApproval).toBe(true);
  });

  it("ADM-3: a small quote above the band still needs approval, unlike the flat ₹2,000 custom threshold", async () => {
    const { worker } = makeApis({ upsellSeed: [ceramicSpot] });
    const req = await worker.additionalWork.raise({ jobId: "job_1", upsellItemId: "up_1", quotedPricePaise: 150_001 });
    expect(req.requiresManagerApproval).toBe(true);
  });

  it("ADM-3: rejects an unknown upsell item", async () => {
    const { worker } = makeApis();
    await expect(
      worker.additionalWork.raise({ jobId: "job_1", upsellItemId: "nope", quotedPricePaise: 100_000 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("ADM-3: rejects a retired upsell item", async () => {
    const { worker } = makeApis({ upsellSeed: [{ ...ceramicSpot, active: false }] });
    await expect(
      worker.additionalWork.raise({ jobId: "job_1", upsellItemId: "up_1", quotedPricePaise: 100_000 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is FORBIDDEN for a worker who doesn't own the job", async () => {
    const { jobRepo } = makeApis();
    void jobRepo;
    const other = createCaller(
      makeTestContext({
        principal: { userId: "u_other", role: "worker", zoneIds: [] },
        now: () => NOW,
        repos: makeTestRepos({ job: createInMemoryJobRepo([jobEntry()]) }),
      })
    );
    await expect(
      other.additionalWork.raise({ jobId: "job_1", catalogItemId: "x", quotedPricePaise: 1_000 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is PRECONDITION_FAILED when the job isn't IN_PROGRESS", async () => {
    const { worker } = makeApis({ jobStatus: "ARRIVED" });
    await expect(
      worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "x", quotedPricePaise: 1_000 })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("(WA-2) fires ADDITIONAL_WORK_REQUESTED for the job's booking", async () => {
    const notification = createInMemoryNotificationRepo();
    const { worker } = makeApis({ notification });
    await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "clay_bar", quotedPricePaise: 50_000 });
    expect(notification.records).toEqual([
      expect.objectContaining({ dedupeKey: "bk_1:ADDITIONAL_WORK_REQUESTED" }),
    ]);
  });
});

describe("additionalWork.respond", () => {
  it("approves and resumes the job (ADDITIONAL_WORK → IN_PROGRESS)", async () => {
    const { worker, customer, jobRepo } = makeApis();
    const req = await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "clay_bar", quotedPricePaise: 50_000 });
    const out = await customer.additionalWork.respond({ requestId: req.id, approve: true });
    expect(out.status).toBe("APPROVED");
    expect(out.customerRespondedAt).toBeTruthy();
    expect((await jobRepo.getById("job_1"))?.status).toBe("IN_PROGRESS");
  });

  it("declines and still resumes the job", async () => {
    const { worker, customer, jobRepo } = makeApis();
    const req = await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "clay_bar", quotedPricePaise: 50_000 });
    const out = await customer.additionalWork.respond({ requestId: req.id, approve: false });
    expect(out.status).toBe("DECLINED");
    expect((await jobRepo.getById("job_1"))?.status).toBe("IN_PROGRESS");
  });

  it("blocks approving an over-threshold custom quote until a manager signs off", async () => {
    const { worker, customer, manager } = makeApis();
    const req = await worker.additionalWork.raise({
      jobId: "job_1",
      customDescription: "Big respray",
      quotedPricePaise: 300_000,
    });
    await expect(customer.additionalWork.respond({ requestId: req.id, approve: true })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });

    await manager.additionalWork.managerApprove({ requestId: req.id });
    const out = await customer.additionalWork.respond({ requestId: req.id, approve: true });
    expect(out.status).toBe("APPROVED");
  });

  it("managerApprove is FORBIDDEN for a manager outside the job's zone", async () => {
    const { worker, manager } = makeApis({ managerZones: ["zone_other"] });
    const req = await worker.additionalWork.raise({
      jobId: "job_1",
      customDescription: "Big respray",
      quotedPricePaise: 300_000,
    });
    await expect(manager.additionalWork.managerApprove({ requestId: req.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("EXPIRED once past the auto-decline deadline — and can't be answered", async () => {
    const { worker, customer, awRepo } = makeApis();
    const req = await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "clay_bar", quotedPricePaise: 50_000 });
    // Fast-forward past the 30-min deadline via the sweep.
    await awRepo.expireStale(new Date(NOW + 31 * 60_000).toISOString());
    await expect(customer.additionalWork.respond({ requestId: req.id, approve: true })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("forBooking returns the booking's requests to its owning customer, [] to a stranger", async () => {
    const { worker, customer, repos } = makeApis();
    await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "x", quotedPricePaise: 1_000 });

    const mine = await customer.additionalWork.forBooking({ bookingId: "bk_1" });
    expect(mine).toHaveLength(1);

    const stranger = createCaller(
      makeTestContext({ principal: { userId: "u_stranger", role: "customer", zoneIds: [] }, now: () => NOW, repos })
    );
    await expect(stranger.additionalWork.forBooking({ bookingId: "bk_1" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("is FORBIDDEN for a customer who doesn't own the booking", async () => {
    const { worker, repos } = makeApis();
    const req = await worker.additionalWork.raise({ jobId: "job_1", catalogItemId: "x", quotedPricePaise: 1_000 });
    const stranger = createCaller(
      makeTestContext({ principal: { userId: "u_stranger", role: "customer", zoneIds: [] }, now: () => NOW, repos })
    );
    await expect(stranger.additionalWork.respond({ requestId: req.id, approve: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
