import { describe, it, expect } from "vitest";
import type { JobQueueEntry } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryJobRepo,
  createInMemoryConsumableRepo,
  createInMemoryInventoryRepo,
  createInMemoryBookingRepo,
  createInMemoryAddressRepo,
  createInMemoryZoneRepo,
  createInMemoryAuditRepo,
} from "../repos";

const HUB = "hub_1";
const MANAGER = "u_manager";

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

describe("createInMemoryInventoryRepo (INV2-1)", () => {
  it("is untracked (returns null) until the first restock", async () => {
    const inventory = createInMemoryInventoryRepo();
    expect(await inventory.levelFor(HUB, "WAX_ML")).toBeNull();
    expect(await inventory.decrement(HUB, "WAX_ML", 1000)).toBeNull();
  });

  it("tracks a level once restocked, and decrements never go negative", async () => {
    const inventory = createInMemoryInventoryRepo();
    await inventory.restock(HUB, "WAX_ML", 500);
    expect(await inventory.levelFor(HUB, "WAX_ML")).toBe(500);

    await inventory.decrement(HUB, "WAX_ML", 200);
    expect(await inventory.levelFor(HUB, "WAX_ML")).toBe(300);

    await expect(inventory.decrement(HUB, "WAX_ML", 400)).rejects.toMatchObject({
      hubId: HUB,
      item: "WAX_ML",
      available: 300,
      requested: 400,
    });
    expect(await inventory.levelFor(HUB, "WAX_ML")).toBe(300); // unchanged on rejection
  });

  it("accumulates across repeated restocks", async () => {
    const inventory = createInMemoryInventoryRepo();
    await inventory.restock(HUB, "SHAMPOO_ML", 100);
    await inventory.restock(HUB, "SHAMPOO_ML", 50);
    expect(await inventory.levelFor(HUB, "SHAMPOO_ML")).toBe(150);
  });

  it("keeps hubs and items independent", async () => {
    const inventory = createInMemoryInventoryRepo();
    await inventory.restock(HUB, "WAX_ML", 100);
    await inventory.restock("hub_2", "WAX_ML", 999);
    await inventory.restock(HUB, "SHAMPOO_ML", 999);
    expect(await inventory.levelFor(HUB, "WAX_ML")).toBe(100);
  });
});

describe("consumable.logUsage + inventory (INV2-2)", () => {
  function fullChainCaller(opts: { inventory?: ReturnType<typeof createInMemoryInventoryRepo> } = {}) {
    const inventory = opts.inventory ?? createInMemoryInventoryRepo();
    const repos = makeTestRepos({
      job: createInMemoryJobRepo(jobSeed()),
      consumable: createInMemoryConsumableRepo(),
      booking: createInMemoryBookingRepo([
        {
          id: "bk_1",
          customerId: "u_cust",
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
        },
      ]),
      address: createInMemoryAddressRepo([{ id: "addr_1", ownerId: "u_cust", zoneId: ZONE }]),
      zone: createInMemoryZoneRepo([{ id: ZONE, active: true, geofence: [], hubId: HUB }]),
      inventory,
    });
    const worker = createCaller(makeTestContext({ principal: { userId: WORKER, role: "worker", zoneIds: [] }, repos }));
    const manager = createCaller(
      makeTestContext({ principal: { userId: MANAGER, role: "manager", zoneIds: [ZONE] }, repos }),
    );
    return { worker, manager, inventory };
  }

  it("decrements a tracked hub's stock when usage is logged", async () => {
    const { worker, inventory } = fullChainCaller();
    await inventory.restock(HUB, "WAX_ML", 500);

    await worker.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 150 });

    expect(await inventory.levelFor(HUB, "WAX_ML")).toBe(350);
  });

  it("is PRECONDITION_FAILED when a tracked hub doesn't have enough stock, and logs nothing", async () => {
    const { worker, inventory } = fullChainCaller();
    await inventory.restock(HUB, "WAX_ML", 50);

    await expect(
      worker.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 100 }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

    expect(await inventory.levelFor(HUB, "WAX_ML")).toBe(50);
    expect(await worker.consumable.forJob({ jobId: "job_1" })).toEqual([]);
  });

  it("logs usage unconstrained when the hub has never tracked this item", async () => {
    const { worker } = fullChainCaller();
    await expect(
      worker.consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 999 }),
    ).resolves.toBeDefined();
  });

  it("restock is audit-logged and readable via hubLevels", async () => {
    const audit = createInMemoryAuditRepo();
    const repos = makeTestRepos({
      zone: createInMemoryZoneRepo([{ id: ZONE, active: true, geofence: [], hubId: HUB }]),
      audit,
    });
    const mgr = createCaller(makeTestContext({ principal: { userId: MANAGER, role: "manager", zoneIds: [ZONE] }, repos }));

    const level = await mgr.consumable.restock({ zoneId: ZONE, item: "WAX_ML", quantity: 200 });
    expect(level).toEqual({ hubId: HUB, item: "WAX_ML", quantityOnHand: 200 });

    const levels = await mgr.consumable.hubLevels({ zoneId: ZONE });
    expect(levels).toEqual([{ hubId: HUB, item: "WAX_ML", quantityOnHand: 200 }]);

    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0]).toMatchObject({ action: "inventory.restock", entityType: "InventoryStock" });
  });

  it("restock is FORBIDDEN for a zone outside the manager's own zones", async () => {
    const { manager } = fullChainCaller();
    await expect(
      manager.consumable.restock({ zoneId: "zone_other", item: "WAX_ML", quantity: 10 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("restock is FORBIDDEN for a worker token", async () => {
    const { worker } = fullChainCaller();
    await expect(
      worker.consumable.restock({ zoneId: ZONE, item: "WAX_ML", quantity: 10 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("consumable.usageAnomalies (INV2-3/4)", () => {
  const RANGE = { from: "2020-01-01T00:00:00+05:30", to: "2099-01-01T00:00:00+05:30" };

  function managerCaller(consumable: ReturnType<typeof createInMemoryConsumableRepo>, zoneIds: string[] = [ZONE]) {
    return createCaller(
      makeTestContext({ principal: { userId: MANAGER, role: "manager", zoneIds }, repos: makeTestRepos({ consumable }) }),
    );
  }

  it("flags a worker whose per-job usage sits far above the group median", async () => {
    const consumable = createInMemoryConsumableRepo(
      [],
      { job_1: ZONE, job_2: ZONE, job_3: ZONE },
      { job_1: "u_normal_1", job_2: "u_normal_2", job_3: "u_heavy" },
    );
    await consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 100 });
    await consumable.logUsage({ jobId: "job_2", item: "WAX_ML", quantity: 100 });
    await consumable.logUsage({ jobId: "job_3", item: "WAX_ML", quantity: 1000 });

    const flags = await managerCaller(consumable).consumable.usageAnomalies({ zoneId: ZONE, item: "WAX_ML", ...RANGE });

    expect(flags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ workerId: "u_heavy", flagged: true }),
        expect.objectContaining({ workerId: "u_normal_1", flagged: false }),
      ]),
    );
  });

  it("excludes usage from a different zone or item", async () => {
    const consumable = createInMemoryConsumableRepo(
      [],
      { job_1: ZONE, job_2: "zone_other" },
      { job_1: "u_1", job_2: "u_2" },
    );
    await consumable.logUsage({ jobId: "job_1", item: "WAX_ML", quantity: 100 });
    await consumable.logUsage({ jobId: "job_1", item: "SHAMPOO_ML", quantity: 100 });
    await consumable.logUsage({ jobId: "job_2", item: "WAX_ML", quantity: 9999 });

    const flags = await managerCaller(consumable).consumable.usageAnomalies({ zoneId: ZONE, item: "WAX_ML", ...RANGE });
    expect(flags).toEqual([expect.objectContaining({ workerId: "u_1" })]);
  });

  it("is FORBIDDEN for a zone outside the manager's own zones", async () => {
    const consumable = createInMemoryConsumableRepo();
    await expect(
      managerCaller(consumable, ["zone_other"]).consumable.usageAnomalies({ zoneId: ZONE, item: "WAX_ML", ...RANGE }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects to <= from", async () => {
    const consumable = createInMemoryConsumableRepo();
    await expect(
      managerCaller(consumable).consumable.usageAnomalies({
        zoneId: ZONE,
        item: "WAX_ML",
        from: "2026-01-02T00:00:00+05:30",
        to: "2026-01-01T00:00:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is FORBIDDEN for a worker token", async () => {
    const consumable = createInMemoryConsumableRepo();
    const worker = createCaller(
      makeTestContext({ principal: { userId: WORKER, role: "worker", zoneIds: [ZONE] }, repos: makeTestRepos({ consumable }) }),
    );
    await expect(worker.consumable.usageAnomalies({ zoneId: ZONE, item: "WAX_ML", ...RANGE })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
