import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, adminProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { computeNpsScore } from "../nps";

export const npsRouter = router({
  /**
   * Customer answers "how likely are you to recommend us" for a completed
   * booking (NPS-3). Exactly one per booking, mirroring `review.submit`
   * (RATE-1) — a second attempt is CONFLICT.
   */
  submit: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1), score: z.number().int().min(0).max(10), comment: z.string().max(2000).optional() }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      if (booking.status !== "COMPLETED") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "you can only score a completed booking" });
      }
      if (await ctx.repos.nps.getByBooking(booking.id)) {
        throw new TRPCError({ code: "CONFLICT", message: "this booking already has an NPS response" });
      }

      return ctx.repos.nps.create({
        bookingId: booking.id,
        customerId: ctx.principal.userId,
        score: input.score,
        ...(input.comment ? { comment: input.comment } : {}),
      });
    }),

  /** The response already on a booking (or `null`), for the customer who owns it. */
  forBooking: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      return ctx.repos.nps.getByBooking(booking.id);
    }),

  /** City-wide (or one zone's) NPS score over a date range (NPS-3, PRD
   *  §11.7's "NPS tracking" KPI). */
  score: adminProcedure
    .input(
      z.object({
        zoneId: z.string().min(1).optional(),
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      if (Date.parse(input.to) <= Date.parse(input.from)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "`to` must be after `from`" });
      }
      const scores = await ctx.repos.nps.scoresInRange({
        zoneId: input.zoneId,
        fromIso: input.from,
        toIso: input.to,
      });
      return computeNpsScore(scores);
    }),
});
