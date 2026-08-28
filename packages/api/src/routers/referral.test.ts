import { describe, it, expect } from "vitest";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryReferralRepo, createInMemoryWalletRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const REFERRER = "u_referrer";
const NEW_CUSTOMER = "u_new";

function callers() {
  const referral = createInMemoryReferralRepo();
  const wallet = createInMemoryWalletRepo();
  const repos = makeTestRepos({ referral, wallet });
  const asUser = (userId: string) =>
    createCaller(makeTestContext({ principal: { userId, role: "customer", zoneIds: [] }, repos }));
  const referrer = asUser(REFERRER);
  const newCustomer = asUser(NEW_CUSTOMER);
  return { referrer, newCustomer, asUser, referral, wallet };
}

describe("referral.myCode", () => {
  it("generates a code on first request", async () => {
    const { referrer } = callers();
    const result = await referrer.referral.myCode();
    expect(result.code).toHaveLength(8);
  });

  it("is idempotent — asking twice returns the same code", async () => {
    const { referrer } = callers();
    const first = await referrer.referral.myCode();
    const second = await referrer.referral.myCode();
    expect(second.code).toBe(first.code);
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.referral.myCode()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("referral.redeem", () => {
  it("credits both parties' wallets on a successful redemption", async () => {
    const { referrer, newCustomer, wallet } = callers();
    const { code } = await referrer.referral.myCode();

    const redemption = await newCustomer.referral.redeem({ code });

    expect(redemption).toMatchObject({
      referrerCustomerId: REFERRER,
      referredCustomerId: NEW_CUSTOMER,
      referrerCreditPaise: 200_00,
      referredCreditPaise: 200_00,
    });
    expect(await wallet.balance(REFERRER)).toBe(200_00);
    expect(await wallet.balance(NEW_CUSTOMER)).toBe(200_00);
  });

  it("accepts a lowercase / whitespace-padded code", async () => {
    const { referrer, newCustomer } = callers();
    const { code } = await referrer.referral.myCode();
    await expect(newCustomer.referral.redeem({ code: `  ${code.toLowerCase()}  ` })).resolves.toBeDefined();
  });

  it("rejects self-referral — the fraud guard", async () => {
    const { referrer } = callers();
    const { code } = await referrer.referral.myCode();
    await expect(referrer.referral.redeem({ code })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is NOT_FOUND for an unknown code", async () => {
    const { newCustomer } = callers();
    await expect(newCustomer.referral.redeem({ code: "NOPE0000" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a second redemption by the same referred account, even against a different code", async () => {
    const { referrer, newCustomer, asUser } = callers();
    const { code: code1 } = await referrer.referral.myCode();
    await newCustomer.referral.redeem({ code: code1 });

    const thirdReferrer = asUser("u_third");
    const { code: code2 } = await thirdReferrer.referral.myCode();

    await expect(newCustomer.referral.redeem({ code: code2 })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.referral.redeem({ code: "ABCD1234" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("referral.myRedemptions", () => {
  it("lists everyone the caller has referred", async () => {
    const { referrer, newCustomer } = callers();
    const { code } = await referrer.referral.myCode();
    await newCustomer.referral.redeem({ code });

    const redemptions = await referrer.referral.myRedemptions();
    expect(redemptions).toHaveLength(1);
    expect(redemptions[0]).toMatchObject({ referredCustomerId: NEW_CUSTOMER });
  });
});
