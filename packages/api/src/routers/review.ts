import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ReviewTagSchema } from "@sayyed/types";
import { router, protectedProcedure, managerProcedure } from "../trpc";
import { assertRepos } from "../repos";

/** A rating at or below this flags the job for QC review (RATE-1 → MGR-3). */
const LOW_RATING_THRESHOLD = 2;

export const reviewRouter = router({
  /**
   * Customer rates a completed booking (RATE-1). Exactly one per booking —
   * a second attempt is CONFLICT. A low rating auto-flags the job for the
   * manager's QC queue.
   */
  submit: protectedProcedure
    .input(
      z.object({
        bookingId: z.string().min(1),
        rating: z.number().int().min(1).max(5),
        tags: z.array(ReviewTagSchema).max(8).default([]),
        comment: z.string().max(2000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      if (booking.status !== "COMPLETED") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "you can only review a completed booking" });
      }
      if (await ctx.repos.review.getByBooking(booking.id)) {
        throw new TRPCError({ code: "CONFLICT", message: "this booking has already been reviewed" });
      }

      const job = await ctx.repos.job.getByBookingId(booking.id);
      const review = await ctx.repos.review.create({
        bookingId: booking.id,
        workerId: job?.workerId ?? null,
        customerId: ctx.principal.userId,
        rating: input.rating,
        tags: input.tags,
        ...(input.comment ? { comment: input.comment } : {}),
      });

      if (input.rating <= LOW_RATING_THRESHOLD && job) {
        await ctx.repos.qc.flag(job.id, "LOW_RATING");
      }

      return review;
    }),

  /** The review already on a booking (or `null`), for the customer who owns it. */
  forBooking: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      return ctx.repos.review.getByBooking(booking.id);
    }),

  /** A worker's rolled-up rating for the QC/coaching profile (MGR-3). */
  workerSummary: managerProcedure
    .input(z.object({ workerId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      return ctx.repos.review.workerSummary(input.workerId);
    }),
});
