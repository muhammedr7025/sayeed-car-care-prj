import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { VehicleSchema } from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

/** Multi-vehicle garage (PRD §8.1). All procedures are scoped to the signed-in owner. */
const MAX_VEHICLES_PER_GARAGE = 5;

const addVehicleInput = VehicleSchema.omit({ id: true, ownerId: true, createdAt: true });

export const vehicleRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.vehicle.listByOwner(ctx.principal.userId);
  }),

  add: protectedProcedure.input(addVehicleInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const ownerId = ctx.principal.userId;
    const existing = await ctx.repos.vehicle.listByOwner(ownerId);

    if (existing.length >= MAX_VEHICLES_PER_GARAGE) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: `A garage holds at most ${MAX_VEHICLES_PER_GARAGE} vehicles`,
      });
    }
    const plate = input.plate;
    if (plate && existing.some((v) => v.plate?.toUpperCase() === plate.toUpperCase())) {
      throw new TRPCError({ code: "CONFLICT", message: "That number plate is already in your garage" });
    }

    return ctx.repos.vehicle.create({ ...input, ownerId });
  }),

  remove: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const removed = await ctx.repos.vehicle.deleteOwned(input.id, ctx.principal.userId);
      if (!removed) throw new TRPCError({ code: "NOT_FOUND" });
      return { id: input.id };
    }),
});
