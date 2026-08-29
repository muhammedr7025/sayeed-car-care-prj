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
  VehicleSegmentSchema,
} from "@sayyed/types";
import { router, adminProcedure, superAdminProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";
import { resolveSegment, type SegmentFilter } from "../segment-builder";
import { computeCohortRetention } from "../cohort-retention";
import { forecastDemand, addDays } from "@sayyed/forecasting-engine";
import { resolveSchedulingConfig } from "../scheduling-config";

/** ADM-6 — staff roles a `super_admin` may provision or move an account
 *  into. `customer` is deliberately excluded: that path is self-service only
 *  (AUTH-3), never admin-provisioned. */
const StaffRoleSchema = z.enum(["worker", "manager", "admin", "super_admin"]);

/** Mirrors `@sayyed/api`'s `SchedulingConfigOverride` shape (CITY-1/3) —
 *  every field optional, same reasoning as `SegmentFilterSchema` below. */
const SchedulingConfigOverrideSchema = z.object({
  dayStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  dayEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  slotStepMinutes: z.number().int().positive().optional(),
  utcOffsetMinutes: z.number().int().optional(),
  minLeadTimeMinutes: z.number().int().nonnegative().optional(),
  peakWindows: z.array(z.object({ from: z.string().regex(/^\d{2}:\d{2}$/), to: z.string().regex(/^\d{2}:\d{2}$/) })).optional(),
});

/** Mirrors `@sayyed/api`'s `SegmentFilter` shape (MKT-2) — kept local to the
 *  router since `SegmentFilter` itself is a plain TS interface, not a Zod
 *  schema, and this is the only place a client submits one over the wire. */
const SegmentFilterSchema = z.object({
  zoneId: z.string().min(1).optional(),
  vehicleSegment: VehicleSegmentSchema.optional(),
  subscriptionStatus: z.enum(["ACTIVE", "PAUSED", "CANCELLED", "NONE"]).optional(),
  churnRiskDays: z.number().int().positive().optional(),
});

/** UTC ms → the zone's local calendar date as YYYY-MM-DD (mirrors `manager.ts`'s `localDate`). */
function localDate(nowMs: number, offsetMinutes: number): string {
  return new Date(nowMs + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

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
        schedulingConfig: SchedulingConfigOverrideSchema.optional(),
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

  // --- MKT-2: marketing campaigns ------------------------------------------

  campaigns: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.campaign.listAll();
  }),

  /** A live matching-customer count for a segment filter, before creating or
   *  sending a campaign against it (MKT-4's "show a count before sending"). */
  campaignSegmentCount: adminProcedure
    .input(z.object({ segmentFilter: SegmentFilterSchema }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const profiles = await ctx.repos.marketing.customerProfiles();
      const matched = resolveSegment(profiles, input.segmentFilter as SegmentFilter, new Date(ctx.now()).toISOString());
      return { count: matched.length };
    }),

  createCampaign: adminProcedure
    .input(z.object({ name: z.string().min(1), segmentFilter: SegmentFilterSchema, messageBody: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const created = await ctx.repos.campaign.create(input);
      await audit(ctx.repos, ctx.principal.userId, "campaign.create", "Campaign", created.id, null, created);
      return created;
    }),

  /**
   * Resolves the campaign's segment and sends to every matching customer not
   * already sent to (MKT-2) — `CampaignRepo.recordSendIfNew`'s per-(campaign,
   * customer) ledger is what makes re-triggering safe, not the notification
   * outbox (`notify()`'s `(bookingId, event)` key doesn't fit a campaign,
   * which has no booking). Audit-logged once per call with the counts, not
   * once per recipient.
   */
  sendCampaign: adminProcedure
    .input(z.object({ campaignId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const campaign = await ctx.repos.campaign.getById(input.campaignId);
      if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "unknown campaign" });

      const profiles = await ctx.repos.marketing.customerProfiles();
      const matched = resolveSegment(
        profiles,
        campaign.segmentFilter as SegmentFilter,
        new Date(ctx.now()).toISOString()
      );

      let sentCount = 0;
      let skippedCount = 0;
      for (const customerId of matched) {
        const isNew = await ctx.repos.campaign.recordSendIfNew(campaign.id, customerId);
        if (!isNew) {
          skippedCount += 1;
          continue;
        }
        await ctx.notificationSender?.send({
          event: "MARKETING_CAMPAIGN",
          channels: ["WHATSAPP"],
          bookingId: `campaign:${campaign.id}:${customerId}`,
          payload: { message: campaign.messageBody },
        });
        sentCount += 1;
      }

      const result = { matched: matched.length, sent: sentCount, skipped: skippedCount };
      await audit(ctx.repos, ctx.principal.userId, "campaign.send", "Campaign", campaign.id, null, result);
      return result;
    }),

  /** Cohort retention curve (MKT-3/4) — grouped by signup month, one curve
   *  per cohort, month 0 always 100%. */
  retentionCurve: adminProcedure
    .input(z.object({ maxMonthsSinceSignup: z.number().int().min(0).max(24).default(6) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const activity = await ctx.repos.marketing.customerActivity();
      return computeCohortRetention(activity, input.maxMonthsSinceSignup);
    }),

  /**
   * Demand forecast for a zone's capacity planning (FCT-2, PRD §15). "Today"
   * is resolved from the zone's own scheduling config (CITY-1/2), not the
   * platform default — a zone in a different timezone forecasts from its
   * own local date. Fetches a generous 30-day trailing history regardless
   * of `windowDays`; `forecastDemand` (FCT-1) does its own windowing over
   * whatever subset actually falls in range, so overfetching here is safe.
   */
  demandForecast: adminProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        horizonDays: z.number().int().positive().max(90).default(14),
        windowDays: z.number().int().positive().max(90).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const schedulingConfig = resolveSchedulingConfig(await ctx.repos.scheduling.zoneSchedulingConfig(input.zoneId));
      const fromDate = localDate(ctx.now(), schedulingConfig.utcOffsetMinutes);
      const history = await ctx.repos.adminReports.dailyBookingCounts({
        zoneId: input.zoneId,
        fromDate: addDays(fromDate, -30),
        toDate: fromDate,
      });
      return forecastDemand(history, {
        fromDate,
        horizonDays: input.horizonDays,
        ...(input.windowDays != null ? { windowDays: input.windowDays } : {}),
      });
    }),
});
