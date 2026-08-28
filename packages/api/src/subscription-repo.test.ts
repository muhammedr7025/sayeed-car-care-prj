import { describe, it, expect } from "vitest";
import { ActiveSubscriptionExistsError } from "@sayyed/types";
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
