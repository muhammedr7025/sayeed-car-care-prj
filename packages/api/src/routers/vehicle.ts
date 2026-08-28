import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { VehicleSchema } from "@sayyed/types";
import { nextServiceDue, daysUntilDue, isServiceDue } from "@sayyed/booking-engine";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

/** Multi-vehicle garage (PRD §8.1). All procedures are scoped to the signed-in owner. */
const MAX_VEHICLES_PER_GARAGE = 5;
const MAX_PHOTOS_PER_VEHICLE = 6;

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

  /**
   * Adds one photo to a vehicle (VEH-1). Owner-scoped, like every other
   * garage procedure. The storage key is a placeholder pending the real
   * signed upload (`INF-7`), same pattern as `Job`'s before/after photos —
   * the hash and upload flow are real, only the byte storage is deferred.
   */
  addPhoto: protectedProcedure
    .input(z.object({ vehicleId: z.string().min(1), storageKey: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const vehicle = await ctx.repos.vehicle.getById(input.vehicleId);
      if (!vehicle) throw new TRPCError({ code: "NOT_FOUND", message: "unknown vehicle" });
      if (vehicle.ownerId !== ctx.principal.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "not your vehicle" });
      }
      if (vehicle.photoStorageKeys.length >= MAX_PHOTOS_PER_VEHICLE) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `A vehicle holds at most ${MAX_PHOTOS_PER_VEHICLE} photos`,
        });
      }
      return ctx.repos.vehicle.addPhoto(input.vehicleId, input.storageKey);
    }),

  /**
   * A vehicle's service-history timeline + a "next service due" estimate
   * (HIST-1). Owner-scoped. The cadence estimate is derived from the most
   * recent completed service (`@sayyed/booking-engine`'s pure
   * `nextServiceDue`); `null` for a vehicle with no history yet.
   */
  history: protectedProcedure
    .input(z.object({ vehicleId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const vehicle = await ctx.repos.vehicle.getById(input.vehicleId);
      if (!vehicle) throw new TRPCError({ code: "NOT_FOUND", message: "unknown vehicle" });
      if (vehicle.ownerId !== ctx.principal.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "not your vehicle" });
      }

      const timeline = await ctx.repos.history.forVehicle(input.vehicleId);
      const lastCompletedAtIso = timeline[0]?.completedAtIso ?? null;
      const dueIso = nextServiceDue({ lastCompletedAtIso });
      const nowIso = new Date(ctx.now()).toISOString();

      return {
        timeline,
        nextServiceDue: dueIso,
        daysUntilDue: daysUntilDue({ nextDueIso: dueIso, nowIso }),
        isDue: isServiceDue({ nextDueIso: dueIso, nowIso }),
      };
    }),
});
