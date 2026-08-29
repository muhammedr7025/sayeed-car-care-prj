import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { calculatePrice, computeDemandSurcharge, type PricingSurcharge, type PricingDiscount } from "@sayyed/pricing-engine";
import { assertSlotBookable, SlotUnavailableError } from "@sayyed/slot-availability";
import { assertBookingTransitionAllowed, BookingTransitionError } from "@sayyed/booking-engine";
import {
  VehicleSegmentSchema,
  PaymentModeSchema,
  InsufficientWalletBalanceError,
  NoCreditsRemainingError,
} from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { resolveSchedulingConfig } from "../scheduling-config";
import { toPhotoUrl } from "../photo-url";
import { notify } from "../notify";

const createDraftInput = z.object({
  vehicleId: z.string().min(1),
  addressId: z.string().min(1),
  serviceId: z.string().min(1),
  addOnIds: z.array(z.string().min(1)).default([]),
  slotStartsAt: z.string().datetime({ offset: true }),
  promoCode: z.string().min(1).optional(),
  /** WAL-4 — how much wallet balance to apply; capped server-side at the
   *  customer's actual balance, never trusted as-is. */
  walletApplyPaise: z.number().int().nonnegative().optional(),
  /** SUB-5 — redeem one credit from the customer's active subscription
   *  instead of paying. Blocks (doesn't fall back to pay-as-you-go) if there
   *  is no active subscription or it has no credits left — a documented
   *  product decision, not an oversight. */
  useSubscriptionCredit: z.boolean().optional(),
});

export const bookingRouter = router({
  /**
   * A booking's live status for the customer's tracking view (PRD §8.6;
   * TRK-1/TRK-2). `jobStatus` is `null` until a `Job` exists for this
   * booking (dispatch, MGR-2) — the common case for now; the tracking UI
   * falls back to a booking-status message until then. Before/after photo
   * URLs (read-only) are resolved from whatever the worker has actually
   * persisted (JOB-3/JOB-5) via `toPhotoUrl` — a placeholder pending real
   * signed URLs (`INF-7`); both arrays are empty until there's a job.
   */
  get: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });

      const job = await ctx.repos.job.getByBookingId(booking.id);
      let beforePhotoUrls: string[] = [];
      let afterPhotoUrls: string[] = [];
      if (job) {
        const [beforePhotos, afterPhotos] = await Promise.all([
          ctx.repos.photo.listByJob(job.id, "BEFORE"),
          ctx.repos.photo.listByJob(job.id, "AFTER"),
        ]);
        beforePhotoUrls = beforePhotos.map((p) => toPhotoUrl(p.storageKey));
        afterPhotoUrls = afterPhotos.map((p) => toPhotoUrl(p.storageKey));
      }

      // GPS-5 — the map's destination pin. `listByOwner` already returns the
      // full `Address` (geo included); no new repo method needed for one field.
      const addresses = await ctx.repos.address.listByOwner(ctx.principal.userId);
      const destinationGeo = addresses.find((a) => a.id === booking.addressId)?.geo ?? null;

      return {
        booking,
        jobStatus: job?.status ?? null,
        beforePhotoUrls,
        afterPhotoUrls,
        lastKnownGeo: job?.lastKnownGeo ?? null,
        lastLocationAt: job?.lastLocationAt ?? null,
        destinationGeo,
      };
    }),

  /**
   * The real-time channel name for a booking's live position (GPS-3) —
   * customer-owned only. The channel name is deterministic from `bookingId`
   * alone (`booking:<id>`, matching what `job.updateLocation` publishes to)
   * and carries nothing else — never a worker's raw identity, beyond what
   * TRK-2's masked job card already exposes.
   */
  channelFor: protectedProcedure
    .input(z.object({ bookingId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const booking = await ctx.repos.booking.getOwned(input.bookingId, ctx.principal.userId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });
      return { channel: `booking:${booking.id}` };
    }),

  /**
   * Prices a booking and stores it as a DRAFT (PRD §5, §8.3). The total and its
   * `priceTraceId` come from the Pricing Engine — never recomputed elsewhere
   * (non-negotiable #3). A promo code resolves to a real `PROMO` discount via
   * `PromoRepo` (PRICE-1); an unknown/expired/inactive code is BAD_REQUEST,
   * never silently ignored. Zone/peak surcharges still land with ADM-2.
   */
  createDraft: protectedProcedure.input(createDraftInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const customerId = ctx.principal.userId;
    const { catalog, vehicle, address, booking, promo, priceRule, wallet, subscription, scheduling } = ctx.repos;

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

    let discounts: PricingDiscount[] = [];
    if (input.promoCode) {
      const found = await promo.findActiveByCode(input.promoCode, ctx.now());
      if (!found) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "INVALID_PROMO: unknown or expired promo code" });
      }
      discounts = [
        {
          code: "PROMO",
          promoCode: found.code,
          ...(found.percentOff != null ? { percentOff: found.percentOff } : {}),
          ...(found.amountOffPaise != null ? { amountOffPaise: found.amountOffPaise } : {}),
        },
      ];
    }

    // WAL-4 — wallet application at checkout, capped at the customer's real
    // balance (never trusted from the client). The exact amount actually
    // used comes back out of `breakdown.discounts` below, since the Pricing
    // Engine's own clamping can still reduce it further (e.g. a near-free
    // service with a large balance) — that's what gets debited, not this
    // requested figure.
    if (input.walletApplyPaise && input.walletApplyPaise > 0) {
      const balance = await wallet.balance(customerId);
      const applied = Math.min(input.walletApplyPaise, balance);
      if (applied > 0) {
        discounts = [...discounts, { code: "WALLET_CREDIT", amountPaise: applied }];
      }
    }

    // SUB-5 — redeeming a subscription credit is a 100%-off SUBSCRIPTION
    // discount line, reusing the Pricing Engine's existing discount kind
    // rather than inventing a new one. Blocks (BAD_REQUEST/PRECONDITION_
    // FAILED) rather than silently falling back to pay-as-you-go — the
    // credit itself isn't actually redeemed yet, only reserved by recording
    // `subscriptionId` on the draft; the redemption happens at confirm.
    let subscriptionId: string | undefined;
    if (input.useSubscriptionCredit) {
      const activeSub = await subscription.getActiveForCustomer(customerId);
      if (!activeSub) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "no active subscription" });
      }
      if (activeSub.creditsRemaining <= 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "no subscription credits remaining" });
      }
      subscriptionId = activeSub.id;
      discounts = [...discounts, { code: "SUBSCRIPTION", planId: activeSub.planId, percentOff: 100 }];
    }

    const segment = VehicleSegmentSchema.parse(car.segment);
    const slotEndsAtIso = new Date(
      Date.parse(input.slotStartsAt) + service.durationMinutes * 60_000
    ).toISOString();

    // ADM-2 — active zone / peak-slot surcharge rules feed the Pricing Engine.
    // (The CRUD + audit trail is ADM-2's; this is the surcharge *feed*.)
    const surcharges: PricingSurcharge[] = [];
    for (const rule of (await priceRule.list()).filter((r) => r.active)) {
      if (rule.kind === "ZONE_SURCHARGE" && addr.zoneId && rule.zoneId === addr.zoneId) {
        surcharges.push({ code: "ZONE_OUT_OF_AREA", amountPaise: rule.amountPaise, label: "Zone surcharge" });
      }
      if (rule.kind === "PEAK_SLOT_SURCHARGE") {
        const startsAt = Date.parse(input.slotStartsAt);
        if (startsAt >= Date.parse(rule.appliesFrom) && startsAt < Date.parse(rule.appliesTo)) {
          surcharges.push({ code: "PEAK_SLOT", amountPaise: rule.amountPaise, label: "Peak-slot surcharge" });
        }
      }
      // PRICE-2 — an admin per-zone on/off switch; the surcharge amount
      // itself is always computed live from the zone's current utilization
      // (PRICE-1), never a fixed admin-set value like every other rule kind.
      if (rule.kind === "DEMAND_SURGE_TOGGLE" && addr.zoneId && rule.zoneId === addr.zoneId) {
        const capacity = await scheduling.zoneCapacity(addr.zoneId);
        if (capacity > 0) {
          const overlapping = await scheduling.overlappingAssignments(addr.zoneId, input.slotStartsAt, slotEndsAtIso);
          const utilizationPct = (overlapping / capacity) * 100;
          const amountPaise = computeDemandSurcharge(utilizationPct, service.basePriceBySegment[segment]);
          if (amountPaise > 0) {
            surcharges.push({ code: "DEMAND_SURGE", amountPaise, label: "High-demand surcharge" });
          }
        }
      }
    }

    const breakdown = calculatePrice({
      service: { id: service.id, name: service.name, basePriceBySegment: service.basePriceBySegment },
      segment,
      addOns: addOns.map((a) => ({ id: a.id, name: a.name, pricePaise: a.pricePaise })),
      surcharges,
      discounts,
    });

    const walletAppliedPaise = -(breakdown.discounts.find((d) => d.code === "WALLET_CREDIT")?.amountPaise ?? 0);

    const draft = await booking.createDraft({
      customerId,
      vehicleId: input.vehicleId,
      addressId: input.addressId,
      serviceItemId: input.serviceId,
      addOnIds: input.addOnIds,
      slotStartsAt: input.slotStartsAt,
      slotEndsAt: slotEndsAtIso,
      priceTraceId: breakdown.traceId,
      totalPaise: breakdown.totalPaise,
      ...(walletAppliedPaise > 0 ? { walletAppliedPaise } : {}),
      ...(subscriptionId ? { subscriptionId } : {}),
      ...(input.promoCode ? { promoCode: input.promoCode } : {}),
    });

    return { booking: draft, breakdown };
  }),

  /**
   * Moves a DRAFT to PENDING_PAYMENT after re-validating the slot against live
   * capacity (PRD §8.3). This is where a slot taken between draft and confirm is
   * rejected — double-booking is caught at the data layer, not the UI. Payment
   * capture (PAY-2) drives PENDING_PAYMENT → CONFIRMED.
   */
  confirm: protectedProcedure
    .input(
      z.object({
        bookingId: z.string().min(1),
        paymentMode: PaymentModeSchema.default("PAY_NOW"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const customerId = ctx.principal.userId;
      const { booking: bookingRepo, catalog, address, scheduling } = ctx.repos;

      const booking = await bookingRepo.getOwned(input.bookingId, customerId);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "unknown booking" });

      const service = await catalog.getById(booking.serviceItemId);
      if (!service) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "service no longer available" });
      }

      const addr = await address.getOwned(booking.addressId, customerId);
      if (!addr) throw new TRPCError({ code: "NOT_FOUND", message: "unknown address" });
      if (!addr.zoneId) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "address is not in a serviceable zone",
        });
      }
      const zoneId = addr.zoneId;

      const zoneActive = await scheduling.isZoneActive(zoneId);
      const capacity = zoneActive ? await scheduling.zoneCapacity(zoneId) : 0;
      const overlapping = zoneActive
        ? await scheduling.overlappingAssignments(zoneId, booking.slotStartsAt, booking.slotEndsAt)
        : 0;
      // CITY-2 — the zone's own scheduling config, not the platform default.
      const schedulingConfig = resolveSchedulingConfig(await scheduling.zoneSchedulingConfig(zoneId));

      try {
        assertSlotBookable(
          {
            zoneId,
            startsAt: booking.slotStartsAt,
            durationMinutes: service.durationMinutes,
          },
          {
            activeZoneIds: zoneActive ? [zoneId] : [],
            overlappingAssignments: overlapping,
            zoneSlotCapacity: capacity,
            workerDoubleBooked: false,
            leadTimeMinutes: Math.floor((Date.parse(booking.slotStartsAt) - ctx.now()) / 60_000),
            minLeadTimeMinutes: schedulingConfig.minLeadTimeMinutes,
            isPeakWindow: false,
          }
        );
      } catch (err) {
        if (err instanceof SlotUnavailableError) {
          throw new TRPCError({ code: "CONFLICT", message: `${err.reason}: slot no longer bookable` });
        }
        throw err;
      }

      // Pay-after-service (PAY-3): only where the zone enables it; the booking
      // skips PENDING_PAYMENT and confirms now — the detailer collects
      // cash/UPI at completion.
      if (input.paymentMode === "PAY_AFTER") {
        const payAfterAllowed = await scheduling.zonePayAfterEnabled(zoneId);
        if (!payAfterAllowed) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "PAY_AFTER_NOT_ALLOWED: pay-after-service is not offered in this zone",
          });
        }
        try {
          assertBookingTransitionAllowed(booking.status, "CONFIRMED", { payAfterAllowed: true });
        } catch (err) {
          if (err instanceof BookingTransitionError) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${err.code}: ${err.message}` });
          }
          throw err;
        }
        // WAL-4 — nothing has been collected yet for a pay-after booking, so
        // if the wallet credit priced into `totalPaise` is no longer there
        // (spent elsewhere since the draft was made), the safe thing is to
        // fail the confirm rather than silently honor a discount that was
        // never actually deducted.
        if (booking.walletAppliedPaise > 0) {
          try {
            await ctx.repos.wallet.debit({
              customerId,
              amountPaise: booking.walletAppliedPaise,
              reason: "CHECKOUT_REDEMPTION",
              refId: booking.id,
            });
          } catch (err) {
            if (err instanceof InsufficientWalletBalanceError) {
              throw new TRPCError({
                code: "CONFLICT",
                message: "your wallet balance has changed since this booking was priced — please rebook",
              });
            }
            throw err;
          }
        }
        // SUB-5 — same reasoning as the wallet debit above: nothing's been
        // collected yet, so a credit that's disappeared since the draft was
        // made (e.g. the subscription was cancelled) fails the confirm
        // rather than silently honoring a 100%-off line that was never
        // actually redeemed.
        if (booking.subscriptionId) {
          try {
            await ctx.repos.subscription.redeemCredit(booking.subscriptionId);
          } catch (err) {
            if (err instanceof NoCreditsRemainingError) {
              throw new TRPCError({
                code: "CONFLICT",
                message: "your subscription has no credits left — please rebook",
              });
            }
            throw err;
          }
        }
        const confirmed = await bookingRepo.confirmPayAfter(booking.id);
        await notify(ctx, "BOOKING_CONFIRMED", booking.id, { paymentMode: "PAY_AFTER" });
        return confirmed;
      }

      try {
        assertBookingTransitionAllowed(booking.status, "PENDING_PAYMENT");
      } catch (err) {
        if (err instanceof BookingTransitionError) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${err.code}: ${err.message}` });
        }
        throw err;
      }

      return bookingRepo.setStatus(booking.id, "PENDING_PAYMENT");
    }),
});
