import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

/**
 * Read-only wallet views (WAL-2, Phase 2). `credit`/`debit` are internal —
 * called directly by the flows that cause them (referral redemption,
 * subscription top-up, checkout redemption), each with its own `reason` and
 * `refId`, never exposed as a free-standing "adjust my balance" endpoint.
 */
export const walletRouter = router({
  /** Always `SUM(ledger entries)` — there is no stored balance to read. */
  balance: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return { balancePaise: await ctx.repos.wallet.balance(ctx.principal.userId) };
  }),

  history: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.wallet.history(ctx.principal.userId);
  }),
});
