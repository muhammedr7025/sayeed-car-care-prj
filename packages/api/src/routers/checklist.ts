import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { missingRequiredSteps, isChecklistComplete, computeDurationMinutes } from "@sayyed/booking-engine";
import type { ChecklistTemplate, JobDetail } from "@sayyed/types";
import { router, workerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

/** Statuses in which a worker may actively work a checklist — mirrors the
 *  `IN_PROGRESS`/`ADDITIONAL_WORK` window in the job state machine. */
const CHECKLIST_ACTIVE_STATUSES = new Set(["IN_PROGRESS", "ADDITIONAL_WORK"]);

/** Loads a job and asserts the caller owns it (same contract as `job.ts`'s
 *  `assertOwnedJob`) — duplicated locally to avoid a cross-router import;
 *  NOT_FOUND for an unknown job, FORBIDDEN for someone else's. */
async function assertOwnedJob(repos: Repos, jobId: string, workerId: string): Promise<JobDetail> {
  const job = await repos.job.getById(jobId);
  if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
  if (job.workerId !== workerId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });
  }
  return job;
}

/** Loads the active template for a job's service, or NOT_FOUND if none has
 *  been configured yet (ADM territory — service items ship without one by
 *  default until an admin authors it). */
async function loadTemplate(repos: Repos, job: JobDetail): Promise<ChecklistTemplate> {
  const template = await repos.checklist.getTemplateForServiceItem(job.serviceItemId);
  if (!template) {
    throw new TRPCError({ code: "NOT_FOUND", message: "no checklist template configured for this service" });
  }
  return template;
}

export const checklistRouter = router({
  /** Fetches the checklist template for a job's service plus the current
   *  completion state (JOB-4; PRD §9.2, §11.6). */
  getForJob: workerProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      const template = await loadTemplate(ctx.repos, job);
      const completion = await ctx.repos.checklist.getCompletion(input.jobId);
      const completedStepKeys = completion?.completedStepKeys ?? [];
      return {
        template,
        completedStepKeys,
        complete: isChecklistComplete(template, completedStepKeys),
        completedAt: completion?.completedAt,
      };
    }),

  /** Toggles one checklist step on/off. Only while the job is actively being
   *  worked (`IN_PROGRESS`/`ADDITIONAL_WORK`) — a checklist can't be edited
   *  before arrival or after completion. */
  toggleStep: workerProcedure
    .input(z.object({ jobId: z.string().min(1), stepKey: z.string().min(1), completed: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      if (!CHECKLIST_ACTIVE_STATUSES.has(job.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "JOB_NOT_IN_PROGRESS: the checklist can only be edited while the job is in progress",
        });
      }
      const template = await loadTemplate(ctx.repos, job);
      if (!template.steps.some((step) => step.key === input.stepKey)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `unknown checklist step: ${input.stepKey}` });
      }
      const completion = await ctx.repos.checklist.setStepCompletion(
        input.jobId,
        template.id,
        input.stepKey,
        input.completed
      );
      return { completedStepKeys: completion.completedStepKeys, complete: isChecklistComplete(template, completion.completedStepKeys) };
    }),

  /**
   * Marks the checklist complete and stops the per-job timer (JOB-4). THE
   * partial-completion guard: `missingRequiredSteps` is computed here from
   * `ctx.repos.checklist` — persisted server state — and nothing else.
   * There is no "complete"/"completedStepKeys" field anywhere in this
   * procedure's input schema, so a client cannot forge completion.
   *
   * `durationMinutes` is computed server-side from the job's own
   * `startedAt` (set when `job.startWork` ran, JOB-3) and persisted to
   * `Job.durationMinutes` — the timer's result, never client-supplied.
   */
  complete: workerProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      if (job.status !== "IN_PROGRESS") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "JOB_NOT_IN_PROGRESS: the checklist can only be completed while the job is in progress",
        });
      }
      const template = await loadTemplate(ctx.repos, job);
      const completion = await ctx.repos.checklist.getCompletion(input.jobId);
      const completedStepKeys = completion?.completedStepKeys ?? [];
      const missing = missingRequiredSteps(template, completedStepKeys);
      if (missing.length > 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `CHECKLIST_INCOMPLETE: missing steps: ${missing.join(", ")}`,
        });
      }

      const nowIso = new Date(ctx.now()).toISOString();
      const completedCompletion = await ctx.repos.checklist.markComplete(input.jobId, nowIso);
      if (!job.startedAt) {
        // Structurally shouldn't happen — `IN_PROGRESS` is only reached via
        // `job.startWork`, which always sets `startedAt` — but never persist
        // a duration computed from a missing start time.
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "job has no startedAt to time against" });
      }
      const durationMinutes = computeDurationMinutes(job.startedAt, nowIso);
      await ctx.repos.job.setDurationMinutes(input.jobId, durationMinutes);

      return { completion: completedCompletion, durationMinutes };
    }),
});
