import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { buildOrderPayload } from "@sayyed/payments";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

export const paymentRouter = router({
  /**
   * Creates a Razorpay order for a booking that has been confirmed to
   * PENDING_PAYMENT (PRD §8.4). The frontend uses `orderId` + `keyId` to open
   * the Razorpay checkout widget; the webhook drives PENDING_PAYMENT → CONFIRMED.
   */
  createOrder: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      if (!ctx.payments) {
        throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "payments not configured" });
      }

      const customerId = ctx.principal.userId;
      const booking = await ctx.repos.booking.getOwned(input.bookingId, customerId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      if (booking.status !== "PENDING_PAYMENT") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "booking is not awaiting payment",
        });
      }

      const payload = buildOrderPayload({ bookingId: booking.id, amountPaise: booking.totalPaise });
      const order = await ctx.payments.createOrder(payload);

      return {
        orderId: order.id,
        amountPaise: payload.amount,
        currency: payload.currency,
        keyId: ctx.payments.keyId,
      };
    }),
});
