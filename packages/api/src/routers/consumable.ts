import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ConsumableItemSchema, InsufficientStockError } from "@sayyed/types";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { router, workerProcedure, managerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";
import { flagUsageAnomalies } from "../inventory-anomaly";

/** Loads a job, asserts the caller owns it, and requires it be actively
 *  worked (WKR-2 usage is logged mid-service, mirroring AWR-1's job-state
 *  restriction on `additionalWork.raise`). */
async function assertActiveOwnedJob(repos: Repos, jobId: string, workerId: string) {
  const job = await repos.job.getById(jobId);
  if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
  if (job.workerId !== workerId) throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });
  if (job.status !== "IN_PROGRESS" && job.status !== "ADDITIONAL_WORK") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "job is not being actively worked" });
  }
  return job;
}

/** Job -> Booking -> Address -> Zone -> Hub. `null` at any hop (including an
 *  address with no serviceable zone, or a zone with no hub configured) just
 *  means stock isn't resolvable for this job — INV2-2 treats that the same
 *  as "untracked", never as a reason to block logging usage. */
async function resolveJobHub(repos: Repos, jobId: string): Promise<string | null> {
  const job = await repos.job.getById(jobId);
  if (!job) return null;
  const booking = await repos.booking.getById(job.bookingId);
  if (!booking) return null;
  const zoneId = await repos.address.getZoneId(booking.addressId);
  if (!zoneId) return null;
  const zone = (await repos.zone.list()).find((z) => z.id === zoneId);
  return zone?.hubId ?? null;
}

/** Records a restock in the audit log (mirrors ADM-2's `audit` helper). */
async function auditRestock(repos: Repos, actorId: string, hubId: string, item: string, quantity: number, level: unknown) {
  await repos.audit.record({
    actorId,
    action: "inventory.restock",
    entityType: "InventoryStock",
    entityId: `${hubId}:${item}`,
    before: null,
    after: { ...(level as object), restockedQuantity: quantity },
  });
}

export const consumableRouter = router({
  /** Log consumable usage against a job in progress (WKR-2). */
  logUsage: workerProcedure
    .input(
      z.object({
        jobId: z.string().min(1),
        item: ConsumableItemSchema,
        quantity: z.number().int().positive().max(1000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      await assertActiveOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);

      // INV2-2 — decrement first: if the hub tracks this item and doesn't
      // have enough, the usage is never logged at all (no phantom record for
      // stock that was never actually taken). An unresolvable hub, or an
      // untracked (hub, item), is not an error — decrement is simply a no-op.
      const hubId = await resolveJobHub(ctx.repos, input.jobId);
      if (hubId) {
        try {
          await ctx.repos.inventory.decrement(hubId, input.item, input.quantity);
        } catch (err) {
          if (err instanceof InsufficientStockError) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: err.message });
          }
          throw err;
        }
      }

      return ctx.repos.consumable.logUsage(input);
    }),

  /** Everything logged so far on one job — the worker's own running tally. */
  forJob: workerProcedure.input(z.object({ jobId: z.string().min(1) })).query(async ({ ctx, input }) => {
    assertRepos(ctx);
    const job = await ctx.repos.job.getById(input.jobId);
    if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
    if (job.workerId !== ctx.principal.userId) throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });
    return ctx.repos.consumable.forJob(input.jobId);
  }),

  /** Per-item usage totals for a zone in a date range, flagged for restock
   *  once they cross `RESTOCK_THRESHOLDS` (WKR-2's manager-facing alert). */
  zoneUsage: managerProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        throw err;
      }
      if (Date.parse(input.to) <= Date.parse(input.from)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "`to` must be after `from`" });
      }
      return ctx.repos.consumable.usageSummaryForZone({
        zoneId: input.zoneId,
        fromIso: input.from,
        toIso: input.to,
      });
    }),

  /** Current stock levels for a zone's hub (INV2-1) — manager-only, zone-scoped. */
  hubLevels: managerProcedure.input(z.object({ zoneId: z.string().min(1) })).query(async ({ ctx, input }) => {
    assertRepos(ctx);
    try {
      assertZoneAccess(ctx.principal, input.zoneId);
    } catch (err) {
      if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
      throw err;
    }
    const zone = (await ctx.repos.zone.list()).find((z) => z.id === input.zoneId);
    if (!zone?.hubId) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "zone has no hub configured" });
    }
    return ctx.repos.inventory.levelsForHub(zone.hubId);
  }),

  /** Restocks a zone's hub (INV2-2) — the first restock for a (hub, item)
   *  pair is the opt-in moment stock tracking begins for it. Audit-logged
   *  like every other admin/manager write (PRD §11.6). */
  restock: managerProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        item: ConsumableItemSchema,
        quantity: z.number().int().positive().max(100_000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        throw err;
      }
      const zone = (await ctx.repos.zone.list()).find((z) => z.id === input.zoneId);
      if (!zone?.hubId) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "zone has no hub configured" });
      }
      const level = await ctx.repos.inventory.restock(zone.hubId, input.item, input.quantity);
      await auditRestock(ctx.repos, ctx.principal.userId, zone.hubId, input.item, input.quantity, level);
      return level;
    }),

  /** Flags a worker whose per-job usage of one item sits far above the
   *  zone's group median (INV2-3/4) — a wastage/pilferage *signal*, not an
   *  accusation; see `flagUsageAnomalies`'s own docs for what "flagged"
   *  actually means. */
  usageAnomalies: managerProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        item: ConsumableItemSchema,
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        throw err;
      }
      if (Date.parse(input.to) <= Date.parse(input.from)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "`to` must be after `from`" });
      }
      const rates = await ctx.repos.consumable.usageByWorkerForZone({
        zoneId: input.zoneId,
        item: input.item,
        fromIso: input.from,
        toIso: input.to,
      });
      return flagUsageAnomalies(rates);
    }),
});
