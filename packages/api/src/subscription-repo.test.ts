import { describe, it, expect } from "vitest";
import { ActiveSubscriptionExistsError, NoCreditsRemainingError } from "@sayyed/types";
import { createInMemorySubscriptionRepo } from "./repos";

const CUSTOMER = "u_cust";

describe("createInMemorySubscriptionRepo (SUB-2)", () => {
  it("creates an active subscription", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({
      customerId: CUSTOMER,
      planId: "plan_1",
      currentPeriodEnd: "2026-10-01T00:00:00Z",
      creditsRemaining: 2,
    });
    expect(sub).toMatchObject({ customerId: CUSTOMER, planId: "plan_1", status: "ACTIVE", creditsRemaining: 2 });
    expect(await repo.getActiveForCustomer(CUSTOMER)).toEqual(sub);
  });

  it("rejects a second active subscription for the same customer", async () => {
    const repo = createInMemorySubscriptionRepo();
    await repo.create({
      customerId: CUSTOMER,
      planId: "plan_1",
      currentPeriodEnd: "2026-10-01T00:00:00Z",
      creditsRemaining: 2,
    });
    await expect(
      repo.create({ customerId: CUSTOMER, planId: "plan_2", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 4 }),
    ).rejects.toBeInstanceOf(ActiveSubscriptionExistsError);
  });

  it("returns null when a customer has no active subscription", async () => {
    const repo = createInMemorySubscriptionRepo();
    expect(await repo.getActiveForCustomer(CUSTOMER)).toBeNull();
  });

  it("keeps customers' subscriptions independent", async () => {
    const repo = createInMemorySubscriptionRepo();
    await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2 });
    await expect(
      repo.create({ customerId: "u_other", planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2 }),
    ).resolves.toBeDefined();
  });
});

describe("getCurrentForCustomer (SUB-7)", () => {
  it("returns an ACTIVE subscription", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2 });
    expect(await repo.getCurrentForCustomer(CUSTOMER)).toEqual(sub);
  });

  it("returns a PAUSED subscription too", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2 });
    await repo.patch(sub.id, { status: "PAUSED", pausedAt: new Date().toISOString() });
    expect(await repo.getCurrentForCustomer(CUSTOMER)).toMatchObject({ id: sub.id, status: "PAUSED" });
  });

  it("returns null for a CANCELLED subscription", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2 });
    await repo.patch(sub.id, { status: "CANCELLED" });
    expect(await repo.getCurrentForCustomer(CUSTOMER)).toBeNull();
  });
});

describe("redeemCredit (SUB-5)", () => {
  it("decrements creditsRemaining by 1", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 3 });
    const redeemed = await repo.redeemCredit(sub.id);
    expect(redeemed.creditsRemaining).toBe(2);
  });

  it("rejects a redemption once credits reach zero", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });
    await repo.redeemCredit(sub.id);
    await expect(repo.redeemCredit(sub.id)).rejects.toBeInstanceOf(NoCreditsRemainingError);
  });

  it("never goes negative under two near-simultaneous redemptions against a single credit", async () => {
    const repo = createInMemorySubscriptionRepo();
    const sub = await repo.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 1 });

    const results = await Promise.allSettled([repo.redeemCredit(sub.id), repo.redeemCredit(sub.id)]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((await repo.getById(sub.id))!.creditsRemaining).toBe(0);
  });
});
