import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  ServiceCatalogItemSchema,
  AddOnSchema,
  NewPriceRuleSchema,
  GeoPointSchema,
  SocietySchema,
  PhoneE164Schema,
  NewUpsellItemSchema,
  NewSubscriptionPlanSchema,
} from "@sayyed/types";
import { router, adminProcedure, superAdminProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

/** ADM-6 — staff roles a `super_admin` may provision or move an account
 *  into. `customer` is deliberately excluded: that path is self-service only
 *  (AUTH-3), never admin-provisioned. */
const StaffRoleSchema = z.enum(["worker", "manager", "admin", "super_admin"]);

const NewServiceSchema = ServiceCatalogItemSchema.omit({ id: true, createdAt: true });
const ServicePatchSchema = NewServiceSchema.partial();
const NewAddOnSchema = AddOnSchema.omit({ id: true, createdAt: true });
const AddOnPatchSchema = NewAddOnSchema.partial();

/** Records every catalog/pricing change (ADM-2). */
async function audit(
  repos: Repos,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  before: unknown,
  after: unknown
): Promise<void> {
  await repos.audit.record({ actorId, action, entityType, entityId, before, after });
}

/**
 * Admin-only service-catalog CRUD (ADM-1). Every read/write goes straight
 * to `CatalogRepo` — `pricing.quote` reads the same repo with no cache, so
 * a price change here is reflected on the customer's very next quote.
 * `active: false` is the "delete" — a service a booking still references is
 * never hard-deleted.
 */
export const adminRouter = router({
  catalogServices: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.listAllServices();
  }),

  createService: adminProcedure.input(NewServiceSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const created = await ctx.repos.catalog.createService(input);
    await audit(ctx.repos, ctx.principal.userId, "service.create", "ServiceCatalogItem", created.id, null, created);
    return created;
  }),

  updateService: adminProcedure
    .input(z.object({ id: z.string().min(1), patch: ServicePatchSchema }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const existing = await ctx.repos.catalog.getById(input.id);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown service" });
      const updated = await ctx.repos.catalog.updateService(input.id, input.patch);
      await audit(ctx.repos, ctx.principal.userId, "service.update", "ServiceCatalogItem", input.id, existing, updated);
      return updated;
    }),

  catalogAddOns: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.listAllAddOns();
  }),

  createAddOn: adminProcedure.input(NewAddOnSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const created = await ctx.repos.catalog.createAddOn(input);
    await audit(ctx.repos, ctx.principal.userId, "addOn.create", "AddOn", created.id, null, created);
    return created;
  }),

  updateAddOn: adminProcedure
    .input(z.object({ id: z.string().min(1), patch: AddOnPatchSchema }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const [existing] = await ctx.repos.catalog.addOnsByIds([input.id]);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown add-on" });
      const updated = await ctx.repos.catalog.updateAddOn(input.id, input.patch);
      await audit(ctx.repos, ctx.principal.userId, "addOn.update", "AddOn", input.id, existing, updated);
      return updated;
    }),

  // --- ADM-2: dynamic pricing rules ---
  priceRules: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.priceRule.list();
  }),

  createPriceRule: adminProcedure.input(NewPriceRuleSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const created = await ctx.repos.priceRule.create(input);
    await audit(ctx.repos, ctx.principal.userId, "priceRule.create", "PriceRule", created.id, null, created);
    return created;
  }),

  updatePriceRule: adminProcedure
    .input(z.object({ id: z.string().min(1), patch: z.object({ active: z.boolean() }).partial() }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const before = (await ctx.repos.priceRule.list()).find((r) => r.id === input.id);
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "unknown price rule" });
      const updated = await ctx.repos.priceRule.update(input.id, input.patch);
      await audit(ctx.repos, ctx.principal.userId, "priceRule.update", "PriceRule", input.id, before, updated);
      return updated;
    }),

  auditLog: adminProcedure
    .input(z.object({ limit: z.number().int().positive().max(200).default(50) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      return ctx.repos.audit.listRecent(input.limit);
    }),

  // --- ADM-4: zone & society setup (config-driven, no code deploy) ---
  createHub: adminProcedure
    .input(z.object({ name: z.string().min(1), managerId: z.string().min(1), geo: GeoPointSchema }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const manager = await ctx.repos.user.findById(input.managerId);
      if (!manager || manager.role !== "manager") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "hub manager must be a manager account" });
      }
      const hub = await ctx.repos.hub.create(input);
      await audit(ctx.repos, ctx.principal.userId, "hub.create", "Hub", hub.id, null, hub);
      return hub;
    }),

  assignHubManager: adminProcedure
    .input(z.object({ hubId: z.string().min(1), managerId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const manager = await ctx.repos.user.findById(input.managerId);
      if (!manager || manager.role !== "manager") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "hub manager must be a manager account" });
      }
      const hub = await ctx.repos.hub.setManager(input.hubId, input.managerId);
      await audit(ctx.repos, ctx.principal.userId, "hub.assignManager", "Hub", input.hubId, null, hub);
      return hub;
    }),

  createZone: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        hubId: z.string().min(1),
        geofence: z.array(GeoPointSchema).min(3),
        workerCapacity: z.number().int().nonnegative().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const zone = await ctx.repos.zone.create(input);
      await audit(ctx.repos, ctx.principal.userId, "zone.create", "Zone", zone.id, null, zone);
      return zone;
    }),

  createSociety: adminProcedure
    .input(SocietySchema.omit({ id: true, createdAt: true }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const society = await ctx.repos.society.create(input);
      await audit(ctx.repos, ctx.principal.userId, "society.create", "Society", society.id, null, society);
      return society;
    }),

  bulkImportSocieties: adminProcedure
    .input(z.object({ societies: z.array(SocietySchema.omit({ id: true, createdAt: true })).min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const created = await ctx.repos.society.createMany(input.societies);
      await audit(ctx.repos, ctx.principal.userId, "society.bulkImport", "Society", "*", null, {
        count: created.length,
        zoneIds: [...new Set(created.map((s) => s.zoneId))],
      });
      return { imported: created.length };
    }),

  // --- ADM-5: revenue dashboard ---
  revenue: adminProcedure
    .input(
      z.object({
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      if (Date.parse(input.to) <= Date.parse(input.from)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "`to` must be after `from`" });
      }
      return ctx.repos.adminReports.revenueSummary({ fromIso: input.from, toIso: input.to });
    }),

  // --- ADM-6: RBAC — staff provisioning, zone assignment, role changes ---

  /** Provisions a worker/manager/admin/super_admin account (ADM-6) — the
   *  only path that can create a non-customer `User`. `super_admin`-gated:
   *  ordinary catalog/pricing admins may not mint new admin accounts. */
  createStaffAccount: superAdminProcedure
    .input(
      z.object({
        phone: PhoneE164Schema,
        fullName: z.string().min(1).max(120),
        role: StaffRoleSchema,
        zoneIds: z.array(z.string().min(1)).default([]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      if (await ctx.repos.user.findByPhone(input.phone)) {
        throw new TRPCError({ code: "CONFLICT", message: "an account already exists for this phone number" });
      }
      const created = await ctx.repos.user.createStaff(input);
      await audit(ctx.repos, ctx.principal.userId, "staff.create", "User", created.id, null, {
        role: created.role,
        zoneIds: created.zoneIds,
      });
      return created;
    }),

  /** Changes an existing staff account's role and/or zone assignments
   *  (ADM-6). Every change is audit-logged with the before/after role and
   *  zones — this is the "audit log of role changes" the ticket asks for. */
  updateStaffRole: superAdminProcedure
    .input(
      z.object({
        userId: z.string().min(1),
        role: StaffRoleSchema.optional(),
        zoneIds: z.array(z.string().min(1)).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const existing = await ctx.repos.user.findById(input.userId);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown account" });
      if (existing.role === "customer") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "cannot turn a customer into staff this way" });
      }
      const updated = await ctx.repos.user.updateRole(input.userId, {
        role: input.role,
        zoneIds: input.zoneIds,
      });
      await audit(
        ctx.repos,
        ctx.principal.userId,
        "staff.roleChange",
        "User",
        input.userId,
        { role: existing.role, zoneIds: existing.zoneIds },
        { role: updated.role, zoneIds: updated.zoneIds }
      );
      return updated;
    }),

  // --- ADM-3: upsell catalog — what a worker may pitch mid-job ---

  upsellItems: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.upsell.listAll();
  }),

  createUpsellItem: adminProcedure.input(NewUpsellItemSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const created = await ctx.repos.upsell.create(input);
    await audit(ctx.repos, ctx.principal.userId, "upsellItem.create", "UpsellItem", created.id, null, created);
    return created;
  }),

  updateUpsellItem: adminProcedure
    .input(
      z.object({
        id: z.string().min(1),
        patch: z.object({
          name: z.string().min(1).optional(),
          description: z.string().max(2000).optional(),
          minPricePaise: z.number().int().positive().optional(),
          maxPricePaise: z.number().int().positive().optional(),
          active: z.boolean().optional(),
        }),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const existing = await ctx.repos.upsell.getById(input.id);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown upsell item" });

      const nextMin = input.patch.minPricePaise ?? existing.minPricePaise;
      const nextMax = input.patch.maxPricePaise ?? existing.maxPricePaise;
      if (nextMax < nextMin) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "maxPricePaise must be >= minPricePaise" });
      }

      const updated = await ctx.repos.upsell.update(input.id, input.patch);
      await audit(ctx.repos, ctx.principal.userId, "upsellItem.update", "UpsellItem", input.id, existing, updated);
      return updated;
    }),

  // --- SUB-1: subscription plan catalog ---

  subscriptionPlans: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.subscriptionPlan.listAll();
  }),

  createSubscriptionPlan: adminProcedure.input(NewSubscriptionPlanSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const created = await ctx.repos.subscriptionPlan.create(input);
    await audit(ctx.repos, ctx.principal.userId, "subscriptionPlan.create", "SubscriptionPlan", created.id, null, created);
    return created;
  }),

  updateSubscriptionPlan: adminProcedure
    .input(
      z.object({
        id: z.string().min(1),
        patch: z.object({
          name: z.string().min(1).optional(),
          includedCredits: z.number().int().positive().optional(),
          pricePaise: z.number().int().nonnegative().optional(),
          active: z.boolean().optional(),
        }),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const existing = await ctx.repos.subscriptionPlan.getById(input.id);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown subscription plan" });
      const updated = await ctx.repos.subscriptionPlan.update(input.id, input.patch);
      await audit(
        ctx.repos,
        ctx.principal.userId,
        "subscriptionPlan.update",
        "SubscriptionPlan",
        input.id,
        existing,
        updated
      );
      return updated;
    }),
});
