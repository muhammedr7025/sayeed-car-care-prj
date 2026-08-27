import { AddressSchema } from "@sayyed/types";
import { resolveZone } from "@sayyed/geo";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

const createAddressInput = AddressSchema.omit({
  id: true,
  ownerId: true,
  zoneId: true,
  createdAt: true,
});

export const addressRouter = router({
  /**
   * Geocodes an address to a serviceable zone (PRD §8.2). Unserviceable
   * addresses are still saved (with `zoneId: null`) and captured on the
   * "notify me when live" waitlist.
   */
  create: protectedProcedure.input(createAddressInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const ownerId = ctx.principal.userId;

    const zones = await ctx.repos.zone.list();
    const match = resolveZone(input.geo, zones);

    const address = await ctx.repos.address.create({
      ...input,
      ownerId,
      zoneId: match?.id ?? null,
    });

    if (!match) {
      await ctx.repos.waitlist.addLead({
        customerId: ownerId,
        pincode: input.pincode,
        lat: input.geo.lat,
        lng: input.geo.lng,
      });
    }

    return { address, serviceable: match != null };
  }),

  /** The signed-in customer's saved addresses, most recent first (BOOK-2's
   *  address picker; the full Places-driven `/address` UI is LOC-3). */
  list: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.address.listByOwner(ctx.principal.userId);
  }),
});
