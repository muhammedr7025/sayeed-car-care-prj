import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { GeoPointSchema } from "@sayyed/types";
import { isWithin } from "@sayyed/geo";
import { router, workerProcedure } from "../trpc";
import { assertRepos } from "../repos";

/** A worker must be within this many metres of their hub to check in/out
 *  (WKR-1). Admin-configurable per hub is a later enhancement (ADM-4). */
const HUB_CHECKIN_RADIUS_METERS = 200;

const checkInInput = z.object({
  hubId: z.string().min(1),
  geo: GeoPointSchema,
  selfieStorageKey: z.string().min(1),
});

const checkOutInput = z.object({
  geo: GeoPointSchema,
});

export const shiftRouter = router({
  /**
   * Geofenced daily shift check-in (PRD §9.1; WKR-1). Worker-only — a
   * customer or other staff role is FORBIDDEN, not just UNAUTHORIZED. The
   * selfie is a storage key (the upload itself is `INF-7`), same pattern as
   * `Vehicle.photoStorageKeys`. Rejects a second check-in while a shift is
   * already open — check out first.
   */
  checkIn: workerProcedure.input(checkInInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const alreadyOpen = await ctx.repos.shift.findOpenShift(ctx.principal.userId);
    if (alreadyOpen) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "ALREADY_CHECKED_IN: check out of your current shift first",
      });
    }

    const hub = await ctx.repos.hub.getById(input.hubId);
    if (!hub) throw new TRPCError({ code: "NOT_FOUND", message: "unknown hub" });

    if (!isWithin(input.geo, hub.geo, HUB_CHECKIN_RADIUS_METERS)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: `OUT_OF_RANGE: you must be within ${HUB_CHECKIN_RADIUS_METERS}m of the hub to check in`,
      });
    }

    return ctx.repos.shift.checkIn({
      workerId: ctx.principal.userId,
      hubId: input.hubId,
      geo: input.geo,
      selfieStorageKey: input.selfieStorageKey,
    });
  }),

  /** Whether the signed-in worker currently has an open shift (WKR-1) — the
   *  Worker Portal uses this to show "check in" vs. "check out". */
  status: workerProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    const open = await ctx.repos.shift.findOpenShift(ctx.principal.userId);
    return { open };
  }),

  /**
   * Geofenced shift check-out (PRD §9.1; WKR-1) — closes the worker's
   * currently open shift. Re-checks the geofence against the *same* hub the
   * shift was checked in at, same as check-in.
   */
  checkOut: workerProcedure.input(checkOutInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const open = await ctx.repos.shift.findOpenShift(ctx.principal.userId);
    if (!open) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "NOT_CHECKED_IN: no open shift to check out of",
      });
    }

    const hub = await ctx.repos.hub.getById(open.hubId);
    if (!hub) throw new TRPCError({ code: "NOT_FOUND", message: "unknown hub" });

    if (!isWithin(input.geo, hub.geo, HUB_CHECKIN_RADIUS_METERS)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: `OUT_OF_RANGE: you must be within ${HUB_CHECKIN_RADIUS_METERS}m of the hub to check out`,
      });
    }

    return ctx.repos.shift.checkOut(open.id, new Date(ctx.now()).toISOString());
  }),
});
