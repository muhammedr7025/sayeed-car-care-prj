import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ActiveSubscriptionExistsError } from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";

/** Loads a subscription and asserts the caller owns it (SUB-4). */
async function assertOwnedSubscription(repos: Repos, subscriptionId: string, customerId: string) {
  const sub = await repos.subscription.getById(subscriptionId);
  if (!sub) throw new TRPCError({ code: "NOT_FOUND", message: "unknown subscription" });
  if (sub.customerId !== customerId) throw new TRPCError({ code: "FORBIDDEN", message: "not your subscription" });
  return sub;
}

/** Adds `months` calendar months to an ISO instant (SUB-3's billing period end). */
function addMonthsToIso(iso: string, months: number): string {
  const d = new Date(iso);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

export const subscriptionRouter = router({
  /** Active plans a customer can subscribe to (SUB-7) — the retired ones
   *  `admin.subscriptionPlans` also shows are never offered here. */
  plans: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.subscriptionPlan.listActive();
  }),

  /** The caller's own current (`ACTIVE` or `PAUSED`) subscription, or `null`
   *  (SUB-7) — the read side of `subscribe`/`pause`/`resume`/`cancel`/`upgrade`.
   *  Broader than the "one active subscription" invariant check elsewhere,
   *  so a paused subscription is still visible (and resumable) here. */
  mine: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.subscription.getCurrentForCustomer(ctx.principal.userId);
  }),

  /**
   * Creates a new subscription (SUB-3): sets up the billing mandate via the
   * injected `SubscriptionPaymentPort` *before* writing the `Subscription`
   * row, so a mandate failure never leaves an orphaned row behind — there's
   * nothing to roll back because nothing was created yet.
   */
  subscribe: protectedProcedure
    .input(z.object({ planId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      if (!ctx.subscriptionPayments) {
        throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "subscription payments not configured" });
      }

      const customerId = ctx.principal.userId;
      const plan = await ctx.repos.subscriptionPlan.getById(input.planId);
      if (!plan || !plan.active) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "unknown or retired plan" });
      }

      const existing = await ctx.repos.subscription.getActiveForCustomer(customerId);
      if (existing) {
        throw new TRPCError({ code: "CONFLICT", message: "already has an active subscription" });
      }

      let mandateId: string;
      try {
        const mandate = await ctx.subscriptionPayments.setupMandate({
          customerId,
          planId: plan.id,
          amountPaise: plan.pricePaise,
          cadence: plan.cadence,
        });
        mandateId = mandate.mandateId;
      } catch {
        throw new TRPCError({ code: "BAD_GATEWAY", message: "failed to set up billing mandate" });
      }
      void mandateId; // SUB-6 will persist this once auto-renewal needs it to charge

      const months = plan.cadence === "QUARTERLY" ? 3 : 1;
      const currentPeriodEnd = addMonthsToIso(new Date(ctx.now()).toISOString(), months);

      try {
        return await ctx.repos.subscription.create({
          customerId,
          planId: plan.id,
          currentPeriodEnd,
          creditsRemaining: plan.includedCredits,
        });
      } catch (err) {
        if (err instanceof ActiveSubscriptionExistsError) {
          throw new TRPCError({ code: "CONFLICT", message: "already has an active subscription" });
        }
        throw err;
      }
    }),

  /** ACTIVE -> PAUSED (SUB-4). Doesn't touch `currentPeriodEnd`/credits —
   *  `resume` is what accounts for the paused time, on the way back. */
  pause: protectedProcedure
    .input(z.object({ subscriptionId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const sub = await assertOwnedSubscription(ctx.repos, input.subscriptionId, ctx.principal.userId);
      if (sub.status !== "ACTIVE") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `cannot pause a ${sub.status} subscription` });
      }
      return ctx.repos.subscription.patch(sub.id, { status: "PAUSED", pausedAt: new Date(ctx.now()).toISOString() });
    }),

  /**
   * PAUSED -> ACTIVE (SUB-4). "Resume picks the clock back up" (PRD §16) —
   * `currentPeriodEnd` is pushed out by exactly how long the pause lasted,
   * so a customer never loses days they already paid for.
   */
  resume: protectedProcedure
    .input(z.object({ subscriptionId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const sub = await assertOwnedSubscription(ctx.repos, input.subscriptionId, ctx.principal.userId);
      if (sub.status !== "PAUSED" || !sub.pausedAt) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `cannot resume a ${sub.status} subscription` });
      }
      const pausedForMs = ctx.now() - Date.parse(sub.pausedAt);
      const extendedPeriodEnd = new Date(Date.parse(sub.currentPeriodEnd) + Math.max(0, pausedForMs)).toISOString();
      return ctx.repos.subscription.patch(sub.id, {
        status: "ACTIVE",
        pausedAt: null,
        currentPeriodEnd: extendedPeriodEnd,
      });
    }),

  /** ACTIVE or PAUSED -> CANCELLED (SUB-4). Terminal — no more billing, ever. */
  cancel: protectedProcedure
    .input(z.object({ subscriptionId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const sub = await assertOwnedSubscription(ctx.repos, input.subscriptionId, ctx.principal.userId);
      if (sub.status === "CANCELLED") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "subscription is already cancelled" });
      }
      return ctx.repos.subscription.patch(sub.id, { status: "CANCELLED", pausedAt: null });
    }),

  /**
   * Switches an ACTIVE subscription to a different plan (SUB-4). Unused
   * credits carry over, scaled by the ratio of the new plan's included
   * credits to the old one's — a customer with 3 of 4 credits left moving to
   * a plan with 8 included credits keeps 6, not 3 (rounded to the nearest
   * whole credit).
   */
  upgrade: protectedProcedure
    .input(z.object({ subscriptionId: z.string().min(1), newPlanId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const sub = await assertOwnedSubscription(ctx.repos, input.subscriptionId, ctx.principal.userId);
      if (sub.status !== "ACTIVE") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `cannot upgrade a ${sub.status} subscription` });
      }
      const [oldPlan, newPlan] = await Promise.all([
        ctx.repos.subscriptionPlan.getById(sub.planId),
        ctx.repos.subscriptionPlan.getById(input.newPlanId),
      ]);
      if (!newPlan || !newPlan.active) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "unknown or retired plan" });
      }
      const oldCredits = oldPlan?.includedCredits ?? 1;
      const proratedCredits = Math.round((sub.creditsRemaining * newPlan.includedCredits) / oldCredits);
      return ctx.repos.subscription.patch(sub.id, { planId: newPlan.id, creditsRemaining: proratedCredits });
    }),
});
