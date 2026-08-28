import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { MAX_TIP_PAISE } from "@sayyed/types";
import { suggestTipPresets } from "@sayyed/pricing-engine";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

const bookingInput = z.object({ bookingId: z.string().min(1) });

/** TIP-1 — a voluntary post-service tip. Its own line (the `Tip` table), never
 *  folded into the service total or the GST invoice. Optional: the customer can
 *  simply not call `add`, or call it with `amountPaise: 0`. */
export const tipRouter = router({
  /** The tip already on this booking (or `null`), plus the suggested amounts —
   *  everything the "add a tip" prompt needs in one call. Owner-scoped. */
  forBooking: protectedProcedure.input(bookingInput).query(async ({ ctx, input }) => {
    assertRepos(ctx);
    const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
    if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });

    return {
      tip: await ctx.repos.tip.getByBookingId(booking.id),
      presets: suggestTipPresets(booking.totalPaise),
      maxPaise: MAX_TIP_PAISE,
    };
  }),

  /** Records the tip. `amountPaise: 0` is a valid "no tip" — it records nothing
   *  and is not an error. A booking may be tipped once. Owner-scoped, and only
   *  once the job is COMPLETED. */
  add: protectedProcedure
    .input(bookingInput.extend({ amountPaise: z.number().int().min(0).max(MAX_TIP_PAISE) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      if (booking.status !== "COMPLETED") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "a tip can only be added once the service is complete",
        });
      }

      if (input.amountPaise === 0) return { recorded: false as const, tip: null };

      if (await ctx.repos.tip.getByBookingId(booking.id)) {
        throw new TRPCError({ code: "CONFLICT", message: "this booking has already been tipped" });
      }

      return { recorded: true as const, tip: await ctx.repos.tip.record({ bookingId: booking.id, amountPaise: input.amountPaise }) };
    }),
});
