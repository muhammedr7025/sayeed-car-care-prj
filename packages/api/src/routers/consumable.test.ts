import { describe, it, expect } from "vitest";
import type { JobQueueEntry } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryJobRepo, createInMemoryConsumableRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const WORKER = "u_worker";
const ZONE = "zone_koramangala";

const jobSeed = (over: Partial<JobQueueEntry> = {}): JobQueueEntry[] => [
  {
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
  },
];

function workerCaller(over: Parameters<typeof jobSeed>[0] = {}) {
  const consumable = createInMemoryConsumableRepo();
  const api = createCaller(
    makeTestContext({
      principal: { userId: WORKER, role: "worker", zoneIds: [] },
      repos: makeTestRepos({ job: createInMemoryJobRepo(jobSeed(over)), consumable }),
    }),
  );
  return { api, consumable };
}

describe("consumable.logUsage", () => {
  it("logs usage against a job in progress", async () => {
    const { api } = workerCaller();
    const entry = await api.consumable.logUsage({ jobId: "job_1", item: "SHAMPOO_ML", quantity: 200 });
    expect(entry).toMatchObject({ jobId: "job_1", item: "SHAMPOO_ML", quantity: 200 });
  });

  it("is FORBIDDEN for a job that belongs to another worker", async () => {
    const { api } = workerCaller({ workerId: "u_other" });
    await expect(
      api.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 100 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is PRECONDITION_FAILED before the job is being worked", async () => {
    const { api } = workerCaller({ status: "ASSIGNED" });
    await expect(
      api.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 100 }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("rejects a non-positive quantity", async () => {
    const { api } = workerCaller();
    await expect(
      api.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 0 }),
    ).rejects.toThrow();
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(
      anon.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 1 }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("consumable.forJob", () => {
  it("returns the running tally for the caller's own job", async () => {
    const { api } = workerCaller();
    await api.consumable.logUsage({ jobId: "job_1", item: "MICROFIBER_CLOTH", quantity: 3 });
    await api.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 150 });
    expect(await api.consumable.forJob({ jobId: "job_1" })).toHaveLength(2);
  });

  it("is FORBIDDEN for another worker's job", async () => {
    const { api } = workerCaller({ workerId: "u_other" });
    await expect(api.consumable.forJob({ jobId: "job_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("consumable.zoneUsage", () => {
  function managerCaller(zoneIds: string[] = [ZONE]) {
    const consumable = createInMemoryConsumableRepo(
      [],
      { job_1: ZONE, job_2: ZONE, job_3: "zone_other" },
    );
    return createCaller(
      makeTestContext({
        principal: { userId: "u_mgr", role: "manager", zoneIds },
        repos: makeTestRepos({ consumable }),
      }),
    );
  }

  it("totals usage per item within the window and flags restock over threshold", async () => {
    const consumable = createInMemoryConsumableRepo([], { job_1: ZONE });
    await consumable.logUsage({ jobId: "job_1", item: "MICROFIBER_CLOTH", quantity: 30 });
    await consumable.logUsage({ jobId: "job_1", item: "MICROFIBER_CLOTH", quantity: 25 });
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_mgr", role: "manager", zoneIds: [ZONE] },
        repos: makeTestRepos({ consumable }),
      }),
    );
    const summary = await api.consumable.zoneUsage({
      zoneId: ZONE,
      from: "2020-01-01T00:00:00+05:30",
      to: "2099-01-01T00:00:00+05:30",
    });
    expect(summary).toEqual([{ item: "MICROFIBER_CLOTH", totalQuantity: 55, restockNeeded: true }]);
  });

  it("excludes usage from a different zone", async () => {
    const consumable = createInMemoryConsumableRepo([], { job_1: ZONE, job_3: "zone_other" });
    await consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 10 });
    await consumable.logUsage({ jobId: "job_3", item: "WAX_ML", quantity: 9999 });
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_mgr", role: "manager", zoneIds: [ZONE] },
        repos: makeTestRepos({ consumable }),
      }),
    );
    const summary = await api.consumable.zoneUsage({
      zoneId: ZONE,
      from: "2020-01-01T00:00:00+05:30",
      to: "2099-01-01T00:00:00+05:30",
    });
    expect(summary).toEqual([{ item: "WAX_ML", totalQuantity: 10, restockNeeded: false }]);
  });

  it("is FORBIDDEN for a zone outside the manager's own zones", async () => {
    await expect(
      managerCaller(["zone_other"]).consumable.zoneUsage({
        zoneId: ZONE,
        from: "2020-01-01T00:00:00+05:30",
        to: "2099-01-01T00:00:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects to <= from", async () => {
    await expect(
      managerCaller().consumable.zoneUsage({
        zoneId: ZONE,
        from: "2026-01-02T00:00:00+05:30",
        to: "2026-01-01T00:00:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is FORBIDDEN for a worker token", async () => {
    const api = createCaller(
      makeTestContext({
        principal: { userId: WORKER, role: "worker", zoneIds: [ZONE] },
        repos: makeTestRepos(),
      }),
    );
    await expect(
      api.consumable.zoneUsage({ zoneId: ZONE, from: "2020-01-01T00:00:00+05:30", to: "2099-01-01T00:00:00+05:30" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
