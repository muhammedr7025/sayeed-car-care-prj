import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { assertBookingTransitionAllowed, BookingTransitionError } from "@sayyed/booking-engine";
import { router, managerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

/** Loads a booking, resolves its zone, and checks the calling manager owns
 *  that zone (MGR-2) — FORBIDDEN otherwise, before anything is changed. */
async function bookingInManagerZone(ctx: { repos: Repos; principal: { role: string; userId: string; zoneIds: readonly string[] } }, bookingId: string) {
  const booking = await ctx.repos.booking.getById(bookingId);
  if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
  const zoneId = await ctx.repos.address.getZoneId(booking.addressId);
  if (!zoneId) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "booking's address has no serviceable zone" });
  }
  try {
    assertZoneAccess({ ...ctx.principal, role: ctx.principal.role as never }, zoneId);
  } catch (err) {
    if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
    throw err;
  }
  return booking;
}

/** Confirms `workerId` is an actual `worker` account. */
async function assertIsWorker(repos: Repos, workerId: string) {
  const user = await repos.user.findById(workerId);
  if (!user || user.role !== "worker") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "not a worker account" });
  }
}

export const dispatchRouter = router({
  /**
   * Manager assigns a worker to a CONFIRMED booking (MGR-2) — creates the
   * `Job` (status `ASSIGNED`) and moves the booking to `WORKER_ASSIGNED`.
   * A Manager override always wins over `@sayyed/dispatch-engine`'s
   * suggestion; this doesn't consult the engine at all.
   */
  assign: managerProcedure
    .input(z.object({ bookingId: z.string().min(1), workerId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await bookingInManagerZone(ctx, input.bookingId);
      await assertIsWorker(ctx.repos, input.workerId);

      if (booking.status === "CONFIRMED") {
        try {
          assertBookingTransitionAllowed(booking.status, "WORKER_ASSIGNED");
        } catch (err) {
          if (err instanceof BookingTransitionError) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${err.code}: ${err.message}` });
          }
          throw err;
        }
        await ctx.repos.booking.setStatus(booking.id, "WORKER_ASSIGNED");
      } else if (booking.status !== "WORKER_ASSIGNED") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `cannot assign a worker to a booking in status ${booking.status}`,
        });
      }

      return ctx.repos.job.assignWorker(booking.id, input.workerId);
    }),

  /**
   * Repoints an existing job to a different worker (MGR-2) — allowed
   * mid-flow (EN_ROUTE / ARRIVED / …); the job keeps its current status,
   * only `workerId` changes. Both worker apps and the customer stepper
   * pick it up on their next poll.
   */
  reassign: managerProcedure
    .input(z.object({ bookingId: z.string().min(1), workerId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await bookingInManagerZone(ctx, input.bookingId);
      await assertIsWorker(ctx.repos, input.workerId);

      const job = await ctx.repos.job.getByBookingId(booking.id);
      if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "no job to reassign — assign one first" });

      return ctx.repos.job.assignWorker(booking.id, input.workerId);
    }),
});
