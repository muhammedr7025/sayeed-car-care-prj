import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { generateDaySlots, checkSlotAvailability } from "@sayyed/slot-availability";
import { router, publicProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { resolveSchedulingConfig } from "../scheduling-config";

export const slotsRouter = router({
  /** Bookable slots for a service in a zone on a given local date (PRD §8.3). */
  available: publicProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        serviceId: z.string().min(1),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const { catalog, scheduling } = ctx.repos;

      const service = await catalog.getById(input.serviceId);
      if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "unknown service" });

      const zoneActive = await scheduling.isZoneActive(input.zoneId);
      const capacity = zoneActive ? await scheduling.zoneCapacity(input.zoneId) : 0;
      const nowMs = ctx.now();
      // CITY-2 — every zone resolves its own scheduling config (falls back
      // to the platform default when the zone has no override on file).
      const schedulingConfig = resolveSchedulingConfig(await scheduling.zoneSchedulingConfig(input.zoneId));

      const candidates = generateDaySlots(schedulingConfig, input.date, service.durationMinutes);

      const evaluated = await Promise.all(
        candidates.map(async (slot) => {
          const overlapping = zoneActive
            ? await scheduling.overlappingAssignments(input.zoneId, slot.startsAt, slot.endsAt)
            : 0;
          const check = checkSlotAvailability(
            {
              zoneId: input.zoneId,
              startsAt: slot.startsAt,
              durationMinutes: service.durationMinutes,
            },
            {
              activeZoneIds: zoneActive ? [input.zoneId] : [],
              overlappingAssignments: overlapping,
              zoneSlotCapacity: capacity,
              workerDoubleBooked: false,
              leadTimeMinutes: Math.floor((Date.parse(slot.startsAt) - nowMs) / 60_000),
              minLeadTimeMinutes: schedulingConfig.minLeadTimeMinutes,
              isPeakWindow: slot.peakSlot,
            }
          );
          return { slot, bookable: check.bookable };
        })
      );

      return evaluated
        .filter((e) => e.bookable)
        .map(({ slot }) => ({
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          peakSlot: slot.peakSlot,
          surchargeApplies: slot.peakSlot,
        }));
    }),
});
