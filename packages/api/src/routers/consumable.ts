import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ConsumableItemSchema } from "@sayyed/types";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { router, workerProcedure, managerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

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
});
