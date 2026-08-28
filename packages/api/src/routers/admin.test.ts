import { describe, it, expect } from "vitest";
import type { ServiceCatalogItem, AddOn } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryCatalogRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);

const service: ServiceCatalogItem = {
  id: "svc_1",
  name: "Full Detailing",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 180,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const addOn: AddOn = {
  id: "ao_1",
  name: "Engine bay clean",
  description: "",
  pricePaise: 40_000,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const newServiceInput = (() => {
  const { id: _id, createdAt: _c, ...rest } = service;
  return rest;
})();

function caller(role: "admin" | "manager" | "customer" = "admin", seed: ServiceCatalogItem[] = [service], addOns: AddOn[] = [addOn]) {
  const catalog = createInMemoryCatalogRepo(seed, addOns);
  const api = createCaller(
    makeTestContext({
      principal: { userId: "u_admin", role, zoneIds: [] },
      repos: makeTestRepos({ catalog }),
    })
  );
  return { api, catalog };
}

describe("admin catalog CRUD (ADM-1)", () => {
  it("creates a service and it shows up in listAllServices", async () => {
    const { api } = caller("admin", []);
    const created = await api.admin.createService(newServiceInput);
    expect(created.id).toBeTruthy();
    expect((await api.admin.catalogServices()).map((s) => s.name)).toEqual(["Full Detailing"]);
  });

  it("a price update is immediately visible on the next catalog read — no stale cache", async () => {
    const { api } = caller();
    expect((await api.catalog.list({}))[0]!.basePriceBySegment.SUV).toBe(380_000);

    await api.admin.updateService({
      id: "svc_1",
      patch: { basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 420_000, LUXURY: 500_000 } },
    });

    // `booking.createDraft` / `pricing` read the catalog live, so this is the
    // price the customer's very next quote uses.
    expect((await api.catalog.list({}))[0]!.basePriceBySegment.SUV).toBe(420_000);
  });

  it("deactivating a service removes it from the customer-facing list", async () => {
    const { api } = caller();
    await api.admin.updateService({ id: "svc_1", patch: { active: false } });
    expect(await api.catalog.list({})).toEqual([]);
    // still present for the admin
    expect(await api.admin.catalogServices()).toHaveLength(1);
  });

  it("updates an add-on's price", async () => {
    const { api } = caller();
    const updated = await api.admin.updateAddOn({ id: "ao_1", patch: { pricePaise: 55_000 } });
    expect(updated.pricePaise).toBe(55_000);
  });

  it("is NOT_FOUND for an unknown service / add-on", async () => {
    const { api } = caller();
    await expect(api.admin.updateService({ id: "nope", patch: {} })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(api.admin.updateAddOn({ id: "nope", patch: {} })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is FORBIDDEN for a manager or customer token", async () => {
    await expect(caller("manager").api.admin.catalogServices()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("customer").api.admin.createService(newServiceInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("writes an audit-log entry for every catalog/price change (ADM-2)", async () => {
    const { api } = caller();
    await api.admin.updateService({ id: "svc_1", patch: { durationMinutes: 200 } });
    await api.admin.updateAddOn({ id: "ao_1", patch: { pricePaise: 60_000 } });

    const log = await api.admin.auditLog({ limit: 10 });
    expect(log.map((e) => e.action)).toEqual(["addOn.update", "service.update"]);
    expect(log[1]!).toMatchObject({ entityType: "ServiceCatalogItem", entityId: "svc_1", actorId: "u_admin" });
    expect((log[1]!.after as { durationMinutes: number }).durationMinutes).toBe(200);
  });
});

describe("admin price rules (ADM-2)", () => {
  it("creates a zone-surcharge rule and lists it", async () => {
    const { api } = caller();
    const rule = await api.admin.createPriceRule({ kind: "ZONE_SURCHARGE", zoneId: "z1", amountPaise: 5_000 });
    expect(rule).toMatchObject({ kind: "ZONE_SURCHARGE", zoneId: "z1", amountPaise: 5_000, active: true });
    expect((await api.admin.priceRules()).map((r) => r.id)).toEqual([rule.id]);
  });

  it("rejects a promo with neither percentOff nor amountOffPaise", async () => {
    const { api } = caller();
    await expect(
      api.admin.createPriceRule({ kind: "PROMO", code: "EMPTY10", expiresAt: "2099-01-01T00:00:00Z" } as never)
    ).rejects.toThrow();
  });

  it("accepts a promo with a percentOff and audit-logs it", async () => {
    const { api } = caller();
    const rule = await api.admin.createPriceRule({
      kind: "PROMO",
      code: "WELCOME10",
      percentOff: 10,
      expiresAt: "2099-01-01T00:00:00Z",
    });
    expect(rule).toMatchObject({ kind: "PROMO", code: "WELCOME10", percentOff: 10 });
    const log = await api.admin.auditLog({ limit: 5 });
    expect(log[0]!.action).toBe("priceRule.create");
  });

  it("deactivates a rule (the 'delete') and audit-logs the before/after", async () => {
    const { api } = caller();
    const rule = await api.admin.createPriceRule({ kind: "REFERRAL_CREDIT", amountPaise: 10_000 });
    const updated = await api.admin.updatePriceRule({ id: rule.id, patch: { active: false } });
    expect(updated.active).toBe(false);
    const log = await api.admin.auditLog({ limit: 5 });
    expect(log[0]!).toMatchObject({ action: "priceRule.update" });
    expect((log[0]!.before as { active: boolean }).active).toBe(true);
  });
});

describe("admin zone & society setup (ADM-4)", () => {
  const society = {
    name: "Prestige Lakeside Habitat",
    zoneId: "zone_1",
    line: "Prestige Lakeside Habitat, Varthur Road",
    pincode: "560103",
    geo: { lat: 12.9716, lng: 77.5946 },
  };
  const manager = {
    id: "u_mgr",
    role: "manager" as const,
    fullName: "Kavya Iyer",
    phone: "+919886100000",
    zoneIds: [],
    verified: true,
    createdAt: "2026-08-01T00:00:00Z",
  };

  it("creates a hub, a zone, and a society without a code deploy — each audit-logged", async () => {
    const { createInMemoryUserRepo } = await import("../repos");
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role: "admin", zoneIds: [] },
        repos: makeTestRepos({ user: createInMemoryUserRepo([manager]) }),
      })
    );

    const hub = await api.admin.createHub({ name: "Koramangala Hub", managerId: "u_mgr", geo: { lat: 12.93, lng: 77.62 } });
    const zone = await api.admin.createZone({
      name: "Koramangala",
      hubId: hub.id,
      geofence: [
        { lat: 12.9, lng: 77.6 },
        { lat: 12.95, lng: 77.6 },
        { lat: 12.95, lng: 77.65 },
      ],
    });
    const soc = await api.admin.createSociety({ ...society, zoneId: zone.id });

    expect(hub.managerId).toBe("u_mgr");
    expect(zone.id).toBeTruthy();
    expect(soc.name).toBe("Prestige Lakeside Habitat");

    const log = await api.admin.auditLog({ limit: 10 });
    expect(log.map((e) => e.action)).toEqual(["society.create", "zone.create", "hub.create"]);
  });

  it("bulk-imports societies and reports the count", async () => {
    const { createInMemoryUserRepo } = await import("../repos");
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role: "admin", zoneIds: [] },
        repos: makeTestRepos({ user: createInMemoryUserRepo([manager]) }),
      })
    );
    const out = await api.admin.bulkImportSocieties({
      societies: [society, { ...society, name: "Sobha Dream Acres" }],
    });
    expect(out.imported).toBe(2);
  });

  it("rejects a hub manager that isn't a manager account", async () => {
    const { createInMemoryUserRepo } = await import("../repos");
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role: "admin", zoneIds: [] },
        repos: makeTestRepos({ user: createInMemoryUserRepo([{ ...manager, role: "customer" }]) }),
      })
    );
    await expect(
      api.admin.createHub({ name: "X", managerId: "u_mgr", geo: { lat: 1, lng: 2 } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("admin.revenue (ADM-5)", () => {
  it("rolls revenue up by zone and by service for recognised bookings in the window", async () => {
    const { createInMemoryAdminReportsRepo } = await import("../repos");
    const reports = createInMemoryAdminReportsRepo([
      { zoneId: "z1", serviceItemId: "wash", totalPaise: 300_000, createdAtIso: "2026-08-05T00:00:00Z", status: "COMPLETED" },
      { zoneId: "z1", serviceItemId: "detail", totalPaise: 500_000, createdAtIso: "2026-08-10T00:00:00Z", status: "CONFIRMED" },
      { zoneId: "z2", serviceItemId: "wash", totalPaise: 200_000, createdAtIso: "2026-08-12T00:00:00Z", status: "IN_SERVICE" },
      // excluded: cancelled
      { zoneId: "z1", serviceItemId: "wash", totalPaise: 999_999, createdAtIso: "2026-08-06T00:00:00Z", status: "CANCELLED" },
      // excluded: outside the window
      { zoneId: "z1", serviceItemId: "wash", totalPaise: 111_111, createdAtIso: "2026-07-20T00:00:00Z", status: "COMPLETED" },
    ]);
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role: "admin", zoneIds: [] },
        repos: makeTestRepos({ adminReports: reports }),
      })
    );

    const out = await api.admin.revenue({ from: "2026-08-01T00:00:00Z", to: "2026-09-01T00:00:00Z" });
    expect(out.totalPaise).toBe(1_000_000);
    expect(out.bookingCount).toBe(3);
    expect(out.byZone).toEqual([
      { key: "z1", totalPaise: 800_000, bookingCount: 2 },
      { key: "z2", totalPaise: 200_000, bookingCount: 1 },
    ]);
    expect(out.byService.find((b) => b.key === "wash")).toEqual({ key: "wash", totalPaise: 500_000, bookingCount: 2 });
  });

  it("rejects a window where `to` is not after `from`", async () => {
    const { api } = caller();
    await expect(
      api.admin.revenue({ from: "2026-08-10T00:00:00Z", to: "2026-08-01T00:00:00Z" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("ADM-6: staff RBAC", () => {
  async function staffCaller(role: "admin" | "super_admin" | "manager" | "customer" = "super_admin") {
    const { createInMemoryUserRepo, createInMemoryAuditRepo } = await import("../repos");
    const user = createInMemoryUserRepo();
    const audit = createInMemoryAuditRepo();
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_super", role, zoneIds: [] },
        repos: makeTestRepos({ user, audit }),
      })
    );
    return { api, user, audit };
  }

  it("creates a manager account and audits it", async () => {
    const { api, audit } = await staffCaller();
    const created = await api.admin.createStaffAccount({
      phone: "+919886100000",
      fullName: "Kavya Iyer",
      role: "manager",
      zoneIds: ["zone_koramangala"],
    });
    expect(created).toMatchObject({ role: "manager", fullName: "Kavya Iyer", zoneIds: ["zone_koramangala"] });
    expect((await audit.listRecent(10)).map((e) => e.action)).toEqual(["staff.create"]);
  });

  it("rejects creating a second account on an already-registered phone", async () => {
    const { api } = await staffCaller();
    await api.admin.createStaffAccount({ phone: "+919886100000", fullName: "A", role: "worker", zoneIds: [] });
    await expect(
      api.admin.createStaffAccount({ phone: "+919886100000", fullName: "B", role: "manager", zoneIds: [] })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("is FORBIDDEN for a plain admin — only super_admin may provision staff", async () => {
    const { api } = await staffCaller("admin");
    await expect(
      api.admin.createStaffAccount({ phone: "+919886100000", fullName: "A", role: "worker", zoneIds: [] })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is FORBIDDEN for a manager or customer token", async () => {
    for (const role of ["manager", "customer"] as const) {
      const { api } = await staffCaller(role);
      await expect(
        api.admin.createStaffAccount({ phone: "+919886100000", fullName: "A", role: "worker", zoneIds: [] })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("changes a manager's zones and audits the before/after", async () => {
    const { api, user, audit } = await staffCaller();
    const created = await api.admin.createStaffAccount({
      phone: "+919886100000",
      fullName: "Kavya Iyer",
      role: "manager",
      zoneIds: ["zone_koramangala"],
    });
    const updated = await api.admin.updateStaffRole({ userId: created.id, zoneIds: ["zone_indiranagar"] });
    expect(updated.zoneIds).toEqual(["zone_indiranagar"]);
    expect(await user.findById(created.id)).toMatchObject({ zoneIds: ["zone_indiranagar"] });

    const entries = await audit.listRecent(10);
    expect(entries.map((e) => e.action)).toEqual(["staff.roleChange", "staff.create"]);
    expect(entries[0]).toMatchObject({
      before: { role: "manager", zoneIds: ["zone_koramangala"] },
      after: { role: "manager", zoneIds: ["zone_indiranagar"] },
    });
  });

  it("promotes a worker to manager", async () => {
    const { api } = await staffCaller();
    const created = await api.admin.createStaffAccount({
      phone: "+919886100000",
      fullName: "Asha Rao",
      role: "worker",
      zoneIds: [],
    });
    const updated = await api.admin.updateStaffRole({ userId: created.id, role: "manager", zoneIds: ["z1"] });
    expect(updated.role).toBe("manager");
  });

  it("is NOT_FOUND for an unknown account", async () => {
    const { api } = await staffCaller();
    await expect(api.admin.updateStaffRole({ userId: "nope", role: "manager" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("refuses to turn a customer into staff through this endpoint", async () => {
    const { api, user } = await staffCaller();
    const customer = await user.createCustomer({ phone: "+919886199999" });
    await expect(
      api.admin.updateStaffRole({ userId: customer.id, role: "manager" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(
      anon.admin.createStaffAccount({ phone: "+919886100000", fullName: "A", role: "worker", zoneIds: [] })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("ADM-3: upsell catalog", () => {
  async function upsellCaller(role: "admin" | "manager" = "admin") {
    const { createInMemoryUpsellRepo, createInMemoryAuditRepo } = await import("../repos");
    const upsell = createInMemoryUpsellRepo();
    const audit = createInMemoryAuditRepo();
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role, zoneIds: [] },
        repos: makeTestRepos({ upsell, audit }),
      })
    );
    return { api, upsell, audit };
  }

  it("creates an upsell item with a price band and audits it", async () => {
    const { api, audit } = await upsellCaller();
    const created = await api.admin.createUpsellItem({
      name: "Ceramic spot treatment",
      description: "",
      minPricePaise: 50_000,
      maxPricePaise: 150_000,
      active: true,
    });
    expect(created).toMatchObject({ name: "Ceramic spot treatment", minPricePaise: 50_000, maxPricePaise: 150_000 });
    expect((await audit.listRecent(10)).map((e) => e.action)).toEqual(["upsellItem.create"]);
  });

  it("rejects a band where max < min", async () => {
    const { api } = await upsellCaller();
    await expect(
      api.admin.createUpsellItem({ name: "Bad band", description: "", minPricePaise: 100_000, maxPricePaise: 50_000, active: true })
    ).rejects.toThrow();
  });

  it("lists every item, active or retired", async () => {
    const { api } = await upsellCaller();
    await api.admin.createUpsellItem({ name: "A", description: "", minPricePaise: 1000, maxPricePaise: 2000, active: true });
    const retired = await api.admin.createUpsellItem({ name: "B", description: "", minPricePaise: 1000, maxPricePaise: 2000, active: true });
    await api.admin.updateUpsellItem({ id: retired.id, patch: { active: false } });
    expect((await api.admin.upsellItems()).map((i) => i.name)).toEqual(["A", "B"]);
  });

  it("rejects an update that would make max < min", async () => {
    const { api } = await upsellCaller();
    const item = await api.admin.createUpsellItem({ name: "A", description: "", minPricePaise: 1000, maxPricePaise: 2000, active: true });
    await expect(
      api.admin.updateUpsellItem({ id: item.id, patch: { maxPricePaise: 500 } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is NOT_FOUND for an unknown item", async () => {
    const { api } = await upsellCaller();
    await expect(api.admin.updateUpsellItem({ id: "nope", patch: { active: false } })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("is FORBIDDEN for a manager token", async () => {
    const { api } = await upsellCaller("manager");
    await expect(
      api.admin.createUpsellItem({ name: "A", description: "", minPricePaise: 1000, maxPricePaise: 2000, active: true })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("SUB-1: subscription plan catalog", () => {
  async function planCaller(role: "admin" | "manager" = "admin") {
    const { createInMemorySubscriptionPlanRepo, createInMemoryAuditRepo } = await import("../repos");
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const audit = createInMemoryAuditRepo();
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role, zoneIds: [] },
        repos: makeTestRepos({ subscriptionPlan, audit }),
      })
    );
    return { api, subscriptionPlan, audit };
  }

  it("creates a plan and audits it", async () => {
    const { api, audit } = await planCaller();
    const created = await api.admin.createSubscriptionPlan({
      name: "Monthly Shine",
      cadence: "MONTHLY",
      includedCredits: 2,
      pricePaise: 999_00,
      active: true,
    });
    expect(created).toMatchObject({ name: "Monthly Shine", cadence: "MONTHLY", includedCredits: 2 });
    expect((await audit.listRecent(10)).map((e) => e.action)).toEqual(["subscriptionPlan.create"]);
  });

  it("lists every plan, active or retired", async () => {
    const { api } = await planCaller();
    await api.admin.createSubscriptionPlan({ name: "A", cadence: "MONTHLY", includedCredits: 1, pricePaise: 500_00, active: true });
    const retired = await api.admin.createSubscriptionPlan({ name: "B", cadence: "QUARTERLY", includedCredits: 4, pricePaise: 2500_00, active: true });
    await api.admin.updateSubscriptionPlan({ id: retired.id, patch: { active: false } });
    expect((await api.admin.subscriptionPlans()).map((p) => p.name)).toEqual(["A", "B"]);
  });

  it("is NOT_FOUND for an unknown plan", async () => {
    const { api } = await planCaller();
    await expect(api.admin.updateSubscriptionPlan({ id: "nope", patch: { active: false } })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("is FORBIDDEN for a manager token", async () => {
    const { api } = await planCaller("manager");
    await expect(
      api.admin.createSubscriptionPlan({ name: "A", cadence: "MONTHLY", includedCredits: 1, pricePaise: 500_00, active: true })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
