import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ServiceTierSchema, VehicleSegmentSchema } from "@sayyed/types";
import { router, publicProcedure } from "../trpc";
import { assertRepos } from "../repos";

/**
 * Service catalog browsing (PRD §8.3). Public — customers browse before signing
 * in. Every price still comes from the catalog's segment matrix / the Pricing
 * Engine; `priceForSegment` here is only a convenience lookup for the list view.
 */
export const catalogRouter = router({
  list: publicProcedure
    .input(
      z
        .object({
          tier: ServiceTierSchema.optional(),
          segment: VehicleSegmentSchema.optional(),
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const items = await ctx.repos.catalog.listActive({ tier: input?.tier });
      const segment = input?.segment;
      return items.map((item) => ({
        ...item,
        priceForSegment: segment ? item.basePriceBySegment[segment] : null,
      }));
    }),

  get: publicProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const item = await ctx.repos.catalog.getById(input.id);
      if (!item) throw new TRPCError({ code: "NOT_FOUND" });
      return item;
    }),

  /** Every active add-on offered alongside a booking (PRD §8.3). Public — same
   *  pre-auth browsing rationale as `list`. */
  addOns: publicProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.listActiveAddOns();
  }),
});
