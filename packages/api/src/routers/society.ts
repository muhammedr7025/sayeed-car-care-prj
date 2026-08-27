import { z } from "zod";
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
});
