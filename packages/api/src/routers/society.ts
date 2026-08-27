import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure } from "../trpc";
import { assertRepos } from "../repos";

/**
 * Admin-onboarded societies for a zone (PRD §8.2, §10.6). Being in this
 * directory IS the "pre-mapped" streamlined flow — the address form shows
 * tower/flat/parking/gate-contact fields for any society returned here.
 *
 * `Society.gateContactProxyToken` is a masking-proxy token; the schema has no
 * raw-phone field at all (non-negotiable #5).
 */
export const societyRouter = router({
  list: publicProcedure
    .input(z.object({ zoneId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      return ctx.repos.society.listByZone(input.zoneId);
    }),

  /**
   * Search partnered societies by name (LOC-3) — the address form's
   * "search for your address" box proxies through this directory until a
   * live Places key (`INF-5`) exists; a real street address with no
   * matching society still needs manual entry (`QuickAddressForm`).
   */
  search: publicProcedure
    .input(z.object({ query: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      return ctx.repos.society.search(input.query);
    }),

  getById: publicProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const society = await ctx.repos.society.getById(input.id);
      if (!society) throw new TRPCError({ code: "NOT_FOUND", message: "unknown society" });
      return society;
    }),
});
