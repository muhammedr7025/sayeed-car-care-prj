import { describe, it, expect } from "vitest";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemorySubscriptionRepo, createInMemorySubscriptionPlanRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";
const NOW = Date.parse("2026-09-01T00:00:00Z");

function callers(opts: {
  subscription?: ReturnType<typeof createInMemorySubscriptionRepo>;
  subscriptionPlan?: ReturnType<typeof createInMemorySubscriptionPlanRepo>;
} = {}) {
  const subscription = opts.subscription ?? createInMemorySubscriptionRepo();
  const subscriptionPlan = opts.subscriptionPlan ?? createInMemorySubscriptionPlanRepo();
  const repos = makeTestRepos({ subscription, subscriptionPlan });
  const customer = createCaller(
    makeTestContext({ principal: { userId: CUSTOMER, role: "customer", zoneIds: [] }, now: () => NOW, repos }),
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
