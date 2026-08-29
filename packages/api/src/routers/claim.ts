import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { router, protectedProcedure, managerProcedure, adminProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

const ACTIVE_STATUSES = ["OPEN", "UNDER_REVIEW"] as const;

/** Loads a claim, resolves its booking's zone, and checks the calling
 *  manager owns it (mirrors `dispatch.ts`'s `bookingInManagerZone` /
 *  `qc.ts`'s `jobInManagerZone`). */
async function claimInManagerZone(
  ctx: { repos: Repos; principal: { role: string; userId: string; zoneIds: readonly string[] } },
  claimId: string
) {
  const claim = await ctx.repos.claim.getById(claimId);
  if (!claim) throw new TRPCError({ code: "NOT_FOUND", message: "unknown claim" });
  const booking = await ctx.repos.booking.getById(claim.bookingId);
  const zoneId = booking ? await ctx.repos.address.getZoneId(booking.addressId) : null;
  if (!zoneId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "claim's booking has no serviceable zone" });
  try {
    assertZoneAccess({ ...ctx.principal, role: ctx.principal.role as never }, zoneId);
  } catch (err) {
    if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
    throw err;
  }
  return claim;
}

export const claimRouter = router({
  /**
   * Customer raises a damage claim against a COMPLETED booking (CLAIM-2).
   * Evidence is a reference to the job's existing before/after `PhotoAsset`s
   * (JOB-3/JOB-5) — never a re-upload — so at least one of each kind must
   * already exist. CONFLICT if an OPEN/UNDER_REVIEW claim is already active
   * on the booking (at most one active claim at a time).
   */
  raise: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1), description: z.string().min(1).max(2000) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      if (booking.status !== "COMPLETED") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "you can only claim against a completed booking" });
      }
      const job = await ctx.repos.job.getByBookingId(booking.id);
      if (!job) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "booking has no completed job" });
      const [before, after] = await Promise.all([
        ctx.repos.photo.listByJob(job.id, "BEFORE"),
        ctx.repos.photo.listByJob(job.id, "AFTER"),
      ]);
      if (before.length === 0 || after.length === 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "a claim needs both before and after photos on file",
        });
      }
      if (await ctx.repos.claim.getActiveForBooking(booking.id)) {
        throw new TRPCError({ code: "CONFLICT", message: "an active claim already exists for this booking" });
      }
      return ctx.repos.claim.create({
        bookingId: booking.id,
        jobId: job.id,
        customerId: ctx.principal.userId,
        description: input.description,
      });
    }),

  /** The claims the calling customer has raised. */
  mine: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.claim.listForCustomer(ctx.principal.userId);
  }),

  /** The active (OPEN/UNDER_REVIEW) claim on one owned booking, or `null` —
   *  mirrors `nps.forBooking`'s shape, used by the tracking page to decide
   *  whether to show the "report an issue" form or an existing claim's status. */
  forBooking: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      return ctx.repos.claim.getActiveForBooking(booking.id);
    }),

  /**
   * Manager's zone-scoped claims queue (CLAIM-3) — every OPEN or
   * UNDER_REVIEW claim in a zone the manager owns.
   */
  managerQueue: managerProcedure
    .input(z.object({ zoneId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        throw err;
      }
      return ctx.repos.claim.listForZone(input.zoneId, ACTIVE_STATUSES);
    }),

  /**
   * Manager review is a recommendation only (CLAIM-3, PRD §11.8's "refund
   * approval above Manager's threshold" implies an admin always finalizes) —
   * moves OPEN -> UNDER_REVIEW and records the recommendation; never sets
   * APPROVED/REJECTED itself.
   */
  managerReview: managerProcedure
    .input(z.object({ claimId: z.string().min(1), recommendApprove: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const claim = await claimInManagerZone(ctx, input.claimId);
      if (claim.status !== "OPEN") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `cannot review a claim in status ${claim.status}` });
      }
      return ctx.repos.claim.patch(claim.id, {
        status: "UNDER_REVIEW",
        managerId: ctx.principal.userId,
        managerRecommendsApprove: input.recommendApprove,
      });
    }),

  /** Admin's claims queue awaiting a decision (CLAIM-4) — UNDER_REVIEW by default. */
  adminQueue: adminProcedure
    .input(z.object({ statuses: z.array(z.enum(["OPEN", "UNDER_REVIEW", "APPROVED", "REJECTED", "COMPENSATED"])).optional() }).optional())
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      return ctx.repos.claim.listAll(input?.statuses ?? ["UNDER_REVIEW"]);
    }),

  /**
   * Admin-only final decision (CLAIM-4) — only an admin can set
   * APPROVED/REJECTED (manager tokens are FORBIDDEN by `adminProcedure`
   * itself). An approval requires a `compensationPaise` amount; a rejection
   * never carries one.
   */
  resolve: adminProcedure
    .input(
      z.object({
        claimId: z.string().min(1),
        approve: z.boolean(),
        compensationPaise: z.number().int().positive().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const claim = await ctx.repos.claim.getById(input.claimId);
      if (!claim) throw new TRPCError({ code: "NOT_FOUND", message: "unknown claim" });
      if (claim.status !== "UNDER_REVIEW") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `cannot resolve a claim in status ${claim.status}` });
      }
      if (input.approve && input.compensationPaise == null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "compensationPaise is required to approve a claim" });
      }
      const before = claim;
      const after = await ctx.repos.claim.patch(claim.id, {
        status: input.approve ? "APPROVED" : "REJECTED",
        compensationPaise: input.approve ? input.compensationPaise! : null,
        resolvedByAdminId: ctx.principal.userId,
      });
      await ctx.repos.audit.record({
        actorId: ctx.principal.userId,
        action: input.approve ? "CLAIM_APPROVED" : "CLAIM_REJECTED",
        entityType: "DamageClaim",
        entityId: claim.id,
        before,
        after,
      });
      return after;
    }),

  /**
   * Pays out an APPROVED claim's compensation via the wallet ledger
   * (CLAIM-5) — reuses `WalletRepo.credit` with the existing
   * `"ADMIN_ADJUSTMENT"` reason (no new payment mechanism). A second call on
   * an already-COMPENSATED claim is PRECONDITION_FAILED, never a double
   * credit.
   */
  compensate: adminProcedure
    .input(z.object({ claimId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const claim = await ctx.repos.claim.getById(input.claimId);
      if (!claim) throw new TRPCError({ code: "NOT_FOUND", message: "unknown claim" });
      if (claim.status !== "APPROVED" || claim.compensationPaise == null) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `cannot compensate a claim in status ${claim.status}` });
      }
      await ctx.repos.wallet.credit({
        customerId: claim.customerId,
        amountPaise: claim.compensationPaise,
        reason: "ADMIN_ADJUSTMENT",
        refId: claim.id,
      });
      return ctx.repos.claim.patch(claim.id, { status: "COMPENSATED" });
    }),
});
