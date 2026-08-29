import { describe, it, expect, vi } from "vitest";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemorySubscriptionRepo, createInMemorySubscriptionPlanRepo } from "../repos";
import type { SubscriptionPaymentPort } from "../context";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";
const NOW = Date.parse("2026-09-01T00:00:00Z");

function callers(opts: {
  subscription?: ReturnType<typeof createInMemorySubscriptionRepo>;
  subscriptionPlan?: ReturnType<typeof createInMemorySubscriptionPlanRepo>;
  subscriptionPayments?: SubscriptionPaymentPort | null;
} = {}) {
  const subscription = opts.subscription ?? createInMemorySubscriptionRepo();
  const subscriptionPlan = opts.subscriptionPlan ?? createInMemorySubscriptionPlanRepo();
  const repos = makeTestRepos({ subscription, subscriptionPlan });
  const customer = createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      now: () => NOW,
      repos,
      subscriptionPayments: opts.subscriptionPayments ?? null,
    }),
  );
  return { customer, subscription, subscriptionPlan };
}

describe("subscription.pause", () => {
  it("moves ACTIVE -> PAUSED and stamps pausedAt", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({
      customerId: CUSTOMER,
      planId: "plan_1",
      currentPeriodEnd: "2026-10-01T00:00:00Z",
      creditsRemaining: 2,
    });
    const { customer } = callers({ subscription });

    const paused = await customer.subscription.pause({ subscriptionId: sub.id });
    expect(paused.status).toBe("PAUSED");
    expect(paused.pausedAt).toBe(new Date(NOW).toISOString());
  });

  it("is PRECONDITION_FAILED for an already-paused subscription", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    const { customer } = callers({ subscription });
    await customer.subscription.pause({ subscriptionId: sub.id });
    await expect(customer.subscription.pause({ subscriptionId: sub.id })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is FORBIDDEN for someone else's subscription", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: "u_other", planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    const { customer } = callers({ subscription });
    await expect(customer.subscription.pause({ subscriptionId: sub.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.subscription.pause({ subscriptionId: "sub_1" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

describe("subscription.resume", () => {
  it("extends currentPeriodEnd by exactly how long the pause lasted", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({
      customerId: CUSTOMER,
      planId: "p",
      currentPeriodEnd: "2026-10-01T00:00:00Z",
      creditsRemaining: 2,
    });
    const pausedAtMs = Date.parse("2026-09-05T00:00:00Z");
    await subscription.patch(sub.id, { status: "PAUSED", pausedAt: new Date(pausedAtMs).toISOString() });

    const resumedAtMs = pausedAtMs + 3 * 86_400_000; // paused for 3 days
    const customerAtResume = createCaller(
      makeTestContext({
        principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
        now: () => resumedAtMs,
        repos: makeTestRepos({ subscription }),
      }),
    );

    const resumed = await customerAtResume.subscription.resume({ subscriptionId: sub.id });
    expect(resumed.status).toBe("ACTIVE");
    expect(resumed.pausedAt).toBeNull();
    expect(resumed.currentPeriodEnd).toBe(new Date(Date.parse("2026-10-01T00:00:00Z") + 3 * 86_400_000).toISOString());
  });

  it("is PRECONDITION_FAILED for an ACTIVE subscription", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    const { customer } = callers({ subscription });
    await expect(customer.subscription.resume({ subscriptionId: sub.id })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });
});

describe("subscription.cancel", () => {
  it("cancels from ACTIVE", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    const { customer } = callers({ subscription });
    const cancelled = await customer.subscription.cancel({ subscriptionId: sub.id });
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("cancels from PAUSED", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    await subscription.patch(sub.id, { status: "PAUSED", pausedAt: new Date(NOW).toISOString() });
    const { customer } = callers({ subscription });
    const cancelled = await customer.subscription.cancel({ subscriptionId: sub.id });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.pausedAt).toBeNull();
  });

  it("is PRECONDITION_FAILED when already cancelled", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    const { customer } = callers({ subscription });
    await customer.subscription.cancel({ subscriptionId: sub.id });
    await expect(customer.subscription.cancel({ subscriptionId: sub.id })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });
});

describe("subscription.upgrade", () => {
  it("prorates unused credits by the ratio of included credits", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const oldPlan = await subscriptionPlan.create({ name: "Basic", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: true });
    const newPlan = await subscriptionPlan.create({ name: "Premium", cadence: "MONTHLY", includedCredits: 8, pricePaise: 900_00, active: true });

    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: oldPlan.id, currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });

    const { customer } = callers({ subscription, subscriptionPlan });
    const upgraded = await customer.subscription.upgrade({ subscriptionId: sub.id, newPlanId: newPlan.id });

    expect(upgraded.planId).toBe(newPlan.id);
    expect(upgraded.creditsRemaining).toBe(6); // 3 * (8/4)
  });

  it("is BAD_REQUEST for an unknown or retired plan", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const retired = await subscriptionPlan.create({ name: "Old", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: false });
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });
    const { customer } = callers({ subscription, subscriptionPlan });

    await expect(customer.subscription.upgrade({ subscriptionId: sub.id, newPlanId: "nope" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(
      customer.subscription.upgrade({ subscriptionId: sub.id, newPlanId: retired.id }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is PRECONDITION_FAILED for a PAUSED subscription", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const newPlan = await subscriptionPlan.create({ name: "Premium", cadence: "MONTHLY", includedCredits: 8, pricePaise: 900_00, active: true });
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });
    await subscription.patch(sub.id, { status: "PAUSED", pausedAt: new Date(NOW).toISOString() });
    const { customer } = callers({ subscription, subscriptionPlan });

    await expect(
      customer.subscription.upgrade({ subscriptionId: sub.id, newPlanId: newPlan.id }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});

describe("subscription.subscribe", () => {
  it("calls the payment port then creates the Subscription (SUB-3)", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const plan = await subscriptionPlan.create({
      name: "Basic",
      cadence: "MONTHLY",
      includedCredits: 4,
      pricePaise: 500_00,
      active: true,
    });
    const setupMandate = vi.fn(async () => ({ mandateId: "mandate_1" }));
    const { customer, subscription } = callers({ subscriptionPlan, subscriptionPayments: { setupMandate, charge: vi.fn(async () => ({ chargeId: "charge_1" })) } });

    const sub = await customer.subscription.subscribe({ planId: plan.id });

    expect(setupMandate).toHaveBeenCalledWith({
      customerId: CUSTOMER,
      planId: plan.id,
      amountPaise: 500_00,
      cadence: "MONTHLY",
    });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.creditsRemaining).toBe(4);
    expect(sub.currentPeriodEnd).toBe(new Date(Date.parse("2026-10-01T00:00:00Z")).toISOString());
    expect(await subscription.getActiveForCustomer(CUSTOMER)).toMatchObject({ id: sub.id });
  });

  it("advances currentPeriodEnd by 3 months for a QUARTERLY plan", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const plan = await subscriptionPlan.create({
      name: "Quarterly",
      cadence: "QUARTERLY",
      includedCredits: 12,
      pricePaise: 1200_00,
      active: true,
    });
    const setupMandate = vi.fn(async () => ({ mandateId: "mandate_1" }));
    const { customer } = callers({ subscriptionPlan, subscriptionPayments: { setupMandate, charge: vi.fn(async () => ({ chargeId: "charge_1" })) } });

    const sub = await customer.subscription.subscribe({ planId: plan.id });
    expect(sub.currentPeriodEnd).toBe(new Date(Date.parse("2026-12-01T00:00:00Z")).toISOString());
  });

  it("is NOT_IMPLEMENTED when subscription payments aren't configured", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const plan = await subscriptionPlan.create({ name: "Basic", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: true });
    const { customer } = callers({ subscriptionPlan, subscriptionPayments: null });

    await expect(customer.subscription.subscribe({ planId: plan.id })).rejects.toMatchObject({
      code: "NOT_IMPLEMENTED",
    });
  });

  it("is BAD_REQUEST for an unknown or retired plan", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const retired = await subscriptionPlan.create({ name: "Old", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: false });
    const setupMandate = vi.fn(async () => ({ mandateId: "mandate_1" }));
    const { customer } = callers({ subscriptionPlan, subscriptionPayments: { setupMandate, charge: vi.fn(async () => ({ chargeId: "charge_1" })) } });

    await expect(customer.subscription.subscribe({ planId: "nope" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(customer.subscription.subscribe({ planId: retired.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setupMandate).not.toHaveBeenCalled();
  });

  it("does not call the port when the customer already has an active subscription", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const plan = await subscriptionPlan.create({ name: "Basic", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: true });
    const subscription = createInMemorySubscriptionRepo();
    await subscription.create({ customerId: CUSTOMER, planId: plan.id, currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    const setupMandate = vi.fn(async () => ({ mandateId: "mandate_1" }));
    const { customer } = callers({ subscription, subscriptionPlan, subscriptionPayments: { setupMandate, charge: vi.fn(async () => ({ chargeId: "charge_1" })) } });

    await expect(customer.subscription.subscribe({ planId: plan.id })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(setupMandate).not.toHaveBeenCalled();
  });

  it("leaves no Subscription row when the port throws (rollback)", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    const plan = await subscriptionPlan.create({ name: "Basic", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: true });
    const setupMandate = vi.fn(async () => {
      throw new Error("mandate setup failed");
    });
    const { customer, subscription } = callers({ subscriptionPlan, subscriptionPayments: { setupMandate, charge: vi.fn(async () => ({ chargeId: "charge_1" })) } });

    await expect(customer.subscription.subscribe({ planId: plan.id })).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(await subscription.getActiveForCustomer(CUSTOMER)).toBeNull();
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.subscription.subscribe({ planId: "plan_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("subscription.plans", () => {
  it("lists active plans only (SUB-7)", async () => {
    const subscriptionPlan = createInMemorySubscriptionPlanRepo();
    await subscriptionPlan.create({ name: "Basic", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: true });
    await subscriptionPlan.create({ name: "Retired", cadence: "MONTHLY", includedCredits: 2, pricePaise: 300_00, active: false });
    const { customer } = callers({ subscriptionPlan });

    const plans = await customer.subscription.plans();
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ name: "Basic" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.subscription.plans()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("subscription.mine", () => {
  it("returns the caller's own active subscription (SUB-7)", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });
    const { customer } = callers({ subscription });

    expect(await customer.subscription.mine()).toMatchObject({ id: sub.id });
  });

  it("returns null when the caller has no active subscription", async () => {
    const { customer } = callers();
    expect(await customer.subscription.mine()).toBeNull();
  });

  it("still returns a PAUSED subscription (so it can be resumed)", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });
    await subscription.patch(sub.id, { status: "PAUSED", pausedAt: new Date(NOW).toISOString() });
    const { customer } = callers({ subscription });

    expect(await customer.subscription.mine()).toMatchObject({ id: sub.id, status: "PAUSED" });
  });

  it("returns null once cancelled", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "p", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });
    await subscription.patch(sub.id, { status: "CANCELLED" });
    const { customer } = callers({ subscription });

    expect(await customer.subscription.mine()).toBeNull();
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.subscription.mine()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
