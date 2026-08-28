import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertTransitionAllowed, JobTransitionError, type JobGuardContext } from "@sayyed/booking-engine";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { router, workerProcedure, protectedProcedure, managerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";
import { notify } from "../notify";

/** A custom (non-catalog) quote above this needs a manager's sign-off
 *  before the customer can approve it (PRD §9.3). */
const MANAGER_APPROVAL_THRESHOLD_PAISE = 200_000;
/** Auto-decline a request the customer never answers after this long. */
const AUTO_DECLINE_MINUTES = 30;

const NO_GUARD: JobGuardContext = {
  beforePhotoAnglesCaptured: [],
  requiredBeforePhotoAngles: [],
  afterPhotoAnglesCaptured: [],
  requiredAfterPhotoAngles: [],
  signedOff: false,
};

function mapTransition(fn: () => void): void {
  try {
    fn();
  } catch (err) {
    if (err instanceof JobTransitionError) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${err.code}: ${err.message}` });
    }
    throw err;
  }
}

async function jobZone(repos: Repos, jobId: string): Promise<string | null> {
  const job = await repos.job.getById(jobId);
  if (!job) return null;
  const booking = await repos.booking.getById(job.bookingId);
  return booking ? repos.address.getZoneId(booking.addressId) : null;
}

export const additionalWorkRouter = router({
  /** Active upsell items a worker may offer (ADM-3) — what `raise` accepts
   *  as `upsellItemId`, with the price band the UI should hint at. */
  upsellCatalog: workerProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.upsell.listActive();
  }),

  /**
   * Worker raises an additional-work request mid-job (AWR-1). The job moves
   * `IN_PROGRESS → ADDITIONAL_WORK` and pauses until the customer responds.
   * A custom (no catalog/upsell item) quote over the flat threshold is
   * flagged `requiresManagerApproval`; an upsell-item quote is instead
   * checked against that item's own price band (ADM-3) — inside the band is
   * auto-approved regardless of the flat threshold, outside it always needs
   * a manager, however small the overage.
   */
  raise: workerProcedure
    .input(
      z
        .object({
          jobId: z.string().min(1),
          catalogItemId: z.string().min(1).optional(),
          upsellItemId: z.string().min(1).optional(),
          customDescription: z.string().min(1).max(2000).optional(),
          quotedPricePaise: z.number().int().positive(),
          photoIds: z.array(z.string().min(1)).default([]),
        })
        .refine((i) => i.catalogItemId != null || i.upsellItemId != null || i.customDescription != null, {
          message: "give a catalog item, an upsell item, or a description",
          path: ["catalogItemId"],
        })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await ctx.repos.job.getById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
      if (job.workerId !== ctx.principal.userId) throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });

      mapTransition(() => assertTransitionAllowed(job.status, "ADDITIONAL_WORK", NO_GUARD));

      let requiresManagerApproval: boolean;
      if (input.upsellItemId != null) {
        const upsell = await ctx.repos.upsell.getById(input.upsellItemId);
        if (!upsell || !upsell.active) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "unknown or retired upsell item" });
        }
        requiresManagerApproval =
          input.quotedPricePaise < upsell.minPricePaise || input.quotedPricePaise > upsell.maxPricePaise;
      } else {
        requiresManagerApproval =
          input.catalogItemId == null && input.quotedPricePaise > MANAGER_APPROVAL_THRESHOLD_PAISE;
      }
      const expiresAt = new Date(ctx.now() + AUTO_DECLINE_MINUTES * 60_000).toISOString();

      const request = await ctx.repos.additionalWork.raise({
        jobId: input.jobId,
        ...(input.catalogItemId ? { catalogItemId: input.catalogItemId } : {}),
        ...(input.upsellItemId ? { upsellItemId: input.upsellItemId } : {}),
        ...(input.customDescription ? { customDescription: input.customDescription } : {}),
        quotedPricePaise: input.quotedPricePaise,
        photoIds: input.photoIds,
        requiresManagerApproval,
        expiresAt,
      });
      await ctx.repos.job.setStatus(input.jobId, "ADDITIONAL_WORK", new Date(ctx.now()).toISOString());
      await notify(ctx, "ADDITIONAL_WORK_REQUESTED", job.bookingId, { requestId: request.id });
      return request;
    }),

  /** Manager signs off on an over-threshold custom quote (AWR-1). Zone-scoped. */
  managerApprove: managerProcedure
    .input(z.object({ requestId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const request = await ctx.repos.additionalWork.getById(input.requestId);
      if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "unknown request" });
      const zoneId = await jobZone(ctx.repos, request.jobId);
      if (!zoneId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "job has no zone" });
      try {
        assertZoneAccess(ctx.principal, zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        throw err;
      }
      return ctx.repos.additionalWork.setManagerApproved(input.requestId, ctx.principal.userId);
    }),

  /**
   * Customer approves or declines (AWR-1). Either way the job resumes
   * (`ADDITIONAL_WORK → IN_PROGRESS`). An over-threshold custom quote can't
   * be approved until a manager has signed off. A request past its
   * auto-decline deadline is EXPIRED and can't be answered.
   */
  respond: protectedProcedure
    .input(z.object({ requestId: z.string().min(1), approve: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const request = await ctx.repos.additionalWork.getById(input.requestId);
      if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "unknown request" });

      const job = await ctx.repos.job.getById(request.jobId);
      const booking = job ? await ctx.repos.booking.getById(job.bookingId) : null;
      if (!booking || booking.customerId !== ctx.principal.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "not your booking" });
      }

      if (request.status !== "PENDING") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `request is already ${request.status}` });
      }
      if (ctx.now() >= Date.parse(request.expiresAt)) {
        await ctx.repos.additionalWork.setStatus(input.requestId, "EXPIRED");
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "EXPIRED: this request has auto-declined" });
      }
      if (input.approve && request.requiresManagerApproval && request.managerApprovedById == null) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "NEEDS_MANAGER_APPROVAL: a manager must approve this quote first",
        });
      }

      const respondedAt = new Date(ctx.now()).toISOString();
      const updated = await ctx.repos.additionalWork.setStatus(
        input.requestId,
        input.approve ? "APPROVED" : "DECLINED",
        { customerRespondedAt: respondedAt }
      );
      mapTransition(() => assertTransitionAllowed("ADDITIONAL_WORK", "IN_PROGRESS", NO_GUARD));
      await ctx.repos.job.setStatus(request.jobId, "IN_PROGRESS", respondedAt);
      return updated;
    }),

  listForJob: workerProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await ctx.repos.job.getById(input.jobId);
      if (!job || job.workerId !== ctx.principal.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });
      }
      return ctx.repos.additionalWork.listForJob(input.jobId);
    }),

  /** Additional-work requests for a booking the customer owns (AWR-2) —
   *  drives the approve/decline card on the tracking screen. */
  forBooking: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      const job = await ctx.repos.job.getByBookingId(booking.id);
      return job ? ctx.repos.additionalWork.listForJob(job.id) : [];
    }),
});
