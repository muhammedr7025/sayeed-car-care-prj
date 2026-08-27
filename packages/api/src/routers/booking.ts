import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { calculatePrice } from "@sayyed/pricing-engine";
import { VehicleSegmentSchema } from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

const createDraftInput = z.object({
  vehicleId: z.string().min(1),
  addressId: z.string().min(1),
  serviceId: z.string().min(1),
  addOnIds: z.array(z.string().min(1)).default([]),
  slotStartsAt: z.string().datetime({ offset: true }),
  promoCode: z.string().min(1).optional(),
});

export const bookingRouter = router({
  /**
   * Prices a booking and stores it as a DRAFT (PRD §5, §8.3). The total and its
   * `priceTraceId` come from the Pricing Engine — never recomputed elsewhere
   * (non-negotiable #3). Surcharge / discount rules land with ADM-2.
   */
  createDraft: protectedProcedure.input(createDraftInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const customerId = ctx.principal.userId;
    const { catalog, vehicle, address, booking } = ctx.repos;

    const service = await catalog.getById(input.serviceId);
    if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "unknown service" });

    const car = await vehicle.getById(input.vehicleId);
    if (!car) throw new TRPCError({ code: "NOT_FOUND", message: "unknown vehicle" });
    if (car.ownerId !== customerId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "not your vehicle" });
    }

    const addr = await address.getOwned(input.addressId, customerId);
    if (!addr) throw new TRPCError({ code: "NOT_FOUND", message: "unknown address" });

    const addOns = await catalog.addOnsByIds(input.addOnIds);
    if (addOns.length !== input.addOnIds.length) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "unknown add-on" });
    }

    const segment = VehicleSegmentSchema.parse(car.segment);
    const breakdown = calculatePrice({
      service: { id: service.id, name: service.name, basePriceBySegment: service.basePriceBySegment },
      segment,
      addOns: addOns.map((a) => ({ id: a.id, name: a.name, pricePaise: a.pricePaise })),
    });

    const slotEndsAt = new Date(
      Date.parse(input.slotStartsAt) + service.durationMinutes * 60_000
    ).toISOString();

    const draft = await booking.createDraft({
      customerId,
      vehicleId: input.vehicleId,
      addressId: input.addressId,
      serviceItemId: input.serviceId,
      addOnIds: input.addOnIds,
      slotStartsAt: input.slotStartsAt,
      slotEndsAt,
      priceTraceId: breakdown.traceId,
      totalPaise: breakdown.totalPaise,
      ...(input.promoCode ? { promoCode: input.promoCode } : {}),
    });

    return { booking: draft, breakdown };
  }),
});
