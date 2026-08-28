import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { router, managerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

const FlagReasonSchema = z.enum(["RANDOM_SAMPLE", "LOW_RATING", "COMPLAINT", "MANUAL"]);

/** Resolves a flagged job to its zone and checks the manager owns it. */
async function jobInManagerZone(
  ctx: { repos: Repos; principal: { role: string; userId: string; zoneIds: readonly string[] } },
  jobId: string
) {
  const job = await ctx.repos.job.getById(jobId);
  if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
  const booking = await ctx.repos.booking.getById(job.bookingId);
  const zoneId = booking ? await ctx.repos.address.getZoneId(booking.addressId) : null;
  if (!zoneId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "job has no serviceable zone" });
  try {
    assertZoneAccess({ ...ctx.principal, role: ctx.principal.role as never }, zoneId);
  } catch (err) {
    if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
    throw err;
  }
  return job;
}

export const qcRouter = router({
  /**
   * The manager's QC review queue for a zone (MGR-3) — flagged, not-yet-
   * reviewed jobs with their before/after photo URLs and whether the
   * checklist was completed. Zone-scoped (`assertZoneAccess`).
   */
  queue: managerProcedure
    .input(z.object({ zoneId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        throw err;
      }
      return ctx.repos.qc.listFlaggedForZone(input.zoneId);
    }),

  /** Flag a job for QC review (MGR-3). Automatic sources — random sample,
   *  low rating, complaint — are wired when `RATE-1`/`NOTIF-1` land; this is
   *  the manual entry point. */
  flag: managerProcedure
    .input(z.object({ jobId: z.string().min(1), reason: FlagReasonSchema.default("MANUAL") }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      await jobInManagerZone(ctx, input.jobId);
      await ctx.repos.qc.flag(input.jobId, input.reason);
      return { jobId: input.jobId, flagged: true as const };
    }),

  markReviewed: managerProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      await jobInManagerZone(ctx, input.jobId);
      await ctx.repos.qc.markReviewed(input.jobId, new Date(ctx.now()).toISOString());
      return { jobId: input.jobId, reviewed: true as const };
    }),

  /** Add a coaching note against the job's worker (MGR-3). */
  addNote: managerProcedure
    .input(z.object({ jobId: z.string().min(1), note: z.string().min(1).max(4000) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await jobInManagerZone(ctx, input.jobId);
      if (!job.workerId) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "job has no worker to coach" });
      }
      return ctx.repos.qc.addCoachingNote({
        workerId: job.workerId,
        jobId: input.jobId,
        managerId: ctx.principal.userId,
        note: input.note,
      });
    }),

  workerNotes: managerProcedure
    .input(z.object({ workerId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      return ctx.repos.qc.listCoachingNotes(input.workerId);
    }),
});
