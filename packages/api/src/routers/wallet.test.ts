import { describe, it, expect } from "vitest";
import { InsufficientWalletBalanceError } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryWalletRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";

function caller(wallet = createInMemoryWalletRepo()) {
  const api = createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      repos: makeTestRepos({ wallet }),
    }),
  );
  return { api, wallet };
}

describe("createInMemoryWalletRepo (WAL-1)", () => {
  it("has a zero balance with no ledger entries", async () => {
    const wallet = createInMemoryWalletRepo();
    expect(await wallet.balance(CUSTOMER)).toBe(0);
  });

  it("derives the balance as the sum of every entry — never a stored field", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 500_00, reason: "REFERRAL_CREDIT" });
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 200_00, reason: "CANCELLATION_CREDIT" });
    await wallet.debit({ customerId: CUSTOMER, amountPaise: 150_00, reason: "CHECKOUT_REDEMPTION" });
    expect(await wallet.balance(CUSTOMER)).toBe(550_00);
    // the balance is exactly the sum of the entries' own signed amounts —
    // recomputing it independently from history must agree.
    const total = (await wallet.history(CUSTOMER)).reduce((s, e) => s + e.amountPaise, 0);
    expect(total).toBe(550_00);
  });

  it("rejects a debit larger than the current balance without writing anything", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 100_00, reason: "REFERRAL_CREDIT" });
    await expect(
      wallet.debit({ customerId: CUSTOMER, amountPaise: 200_00, reason: "CHECKOUT_REDEMPTION" }),
    ).rejects.toBeInstanceOf(InsufficientWalletBalanceError);
    expect(await wallet.balance(CUSTOMER)).toBe(100_00);
    expect(await wallet.history(CUSTOMER)).toHaveLength(1);
  });

  it("allows a debit exactly equal to the balance, leaving zero", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 100_00, reason: "REFERRAL_CREDIT" });
    await wallet.debit({ customerId: CUSTOMER, amountPaise: 100_00, reason: "CHECKOUT_REDEMPTION" });
    expect(await wallet.balance(CUSTOMER)).toBe(0);
  });

  it("keeps each customer's ledger independent", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 300_00, reason: "REFERRAL_CREDIT" });
    await wallet.credit({ customerId: "u_other", amountPaise: 999_00, reason: "REFERRAL_CREDIT" });
    expect(await wallet.balance(CUSTOMER)).toBe(300_00);
  });

  it("records the reason and an optional refId on every entry", async () => {
    const wallet = createInMemoryWalletRepo();
    const entry = await wallet.credit({
      customerId: CUSTOMER,
      amountPaise: 100_00,
      reason: "REFERRAL_CREDIT",
      refId: "ref_abc",
    });
    expect(entry).toMatchObject({ reason: "REFERRAL_CREDIT", refId: "ref_abc", amountPaise: 100_00 });
  });
});

describe("wallet.balance", () => {
  it("returns the caller's own derived balance", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 250_00, reason: "SUBSCRIPTION_TOPUP" });
    const { api } = caller(wallet);
    expect(await api.wallet.balance()).toEqual({ balancePaise: 250_00 });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.wallet.balance()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("wallet.history", () => {
  it("returns only the caller's own entries", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 100_00, reason: "REFERRAL_CREDIT" });
    await wallet.credit({ customerId: "u_other", amountPaise: 500_00, reason: "REFERRAL_CREDIT" });
    const { api } = caller(wallet);
    const history = await api.wallet.history();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ customerId: CUSTOMER, amountPaise: 100_00 });
  });
});
