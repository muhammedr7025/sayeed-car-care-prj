import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { GeoPointSchema } from "@sayyed/types";
import { isWithin } from "@sayyed/geo";
import { router, workerProcedure } from "../trpc";
import { assertRepos } from "../repos";

/** A worker must be within this many metres of their hub to check in (WKR-1).
 *  Admin-configurable per hub is a later enhancement (ADM-4). */
const HUB_CHECKIN_RADIUS_METERS = 200;

const checkInInput = z.object({
  hubId: z.string().min(1),
  geo: GeoPointSchema,
  selfieStorageKey: z.string().min(1),
});

export const shiftRouter = router({
  /**
   * Geofenced daily shift check-in (PRD §9.1; WKR-1). Worker-only — a
   * customer or other staff role is FORBIDDEN, not just UNAUTHORIZED. The
   * selfie is a storage key (the upload itself is `INF-7`), same pattern as
   * `Vehicle.photoStorageKeys`.
   */
  checkIn: workerProcedure.input(checkInInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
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
});
