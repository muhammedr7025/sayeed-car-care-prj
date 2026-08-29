import { describe, it, expect } from "vitest";
import type { ServiceCatalogItem, AddOn, Vehicle, Booking, PhotoAsset, PriceRule, Address } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryCatalogRepo,
  createInMemoryVehicleRepo,
  createInMemoryAddressRepo,
  createInMemoryBookingRepo,
  createInMemorySchedulingRepo,
  createInMemoryPromoRepo,
  createInMemoryPhotoRepo,
  createInMemoryPriceRuleRepo,
  createInMemoryWalletRepo,
  createInMemorySubscriptionRepo,
  type InMemorySchedulingSeed,
  type InMemoryPromoSeed,
} from "../repos";

const createCaller = createCallerFactory(appRouter);

const CUSTOMER = "u_cust";

const service: ServiceCatalogItem = {
  id: "svc",
  name: "Full Detailing",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 180,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const engineBay: AddOn = {
  id: "ao_engine",
  name: "Engine bay clean",
  description: "",
  pricePaise: 40_000,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const suv: Vehicle = {
  id: "veh_1",
  ownerId: CUSTOMER,
  segment: "SUV",
  make: "BMW",
  model: "X5",
  photoStorageKeys: [],
  createdAt: "2026-08-01T00:00:00Z",
};

function caller(
  over: {
    vehicle?: Vehicle;
    ownerOfAddress?: string;
    promos?: InMemoryPromoSeed[];
    priceRules?: PriceRule[];
    wallet?: ReturnType<typeof createInMemoryWalletRepo>;
    subscription?: ReturnType<typeof createInMemorySubscriptionRepo>;
    scheduling?: InMemorySchedulingSeed;
  } = {},
) {
  const vehicle = over.vehicle ?? suv;
  return createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      now: () => Date.parse("2026-08-20T00:00:00Z"),
      repos: makeTestRepos({
        catalog: createInMemoryCatalogRepo([service], [engineBay]),
        vehicle: createInMemoryVehicleRepo([vehicle]),
        address: createInMemoryAddressRepo([
          { id: "addr_1", ownerId: over.ownerOfAddress ?? CUSTOMER, zoneId: "z1" },
        ]),
        booking: createInMemoryBookingRepo(),
        promo: createInMemoryPromoRepo(over.promos ?? []),
        priceRule: createInMemoryPriceRuleRepo(over.priceRules ?? []),
        ...(over.wallet ? { wallet: over.wallet } : {}),
        ...(over.subscription ? { subscription: over.subscription } : {}),
        ...(over.scheduling ? { scheduling: createInMemorySchedulingRepo(over.scheduling) } : {}),
      }),
    })
  );
}

const validInput = {
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceId: "svc",
  addOnIds: ["ao_engine"],
  slotStartsAt: "2026-09-01T09:00:00+05:30",
};

describe("booking.createDraft", () => {
  it("prices via the Pricing Engine and stores a DRAFT with the traceId", async () => {
    const { booking, breakdown } = await caller().booking.createDraft(validInput);
    expect(booking.status).toBe("DRAFT");
    expect(booking.customerId).toBe(CUSTOMER);
    expect(booking.totalPaise).toBe(380_000 + 40_000);
    expect(booking.priceTraceId).toBe(breakdown.traceId);
    expect(breakdown.base.amountPaise).toBe(380_000); // SUV base
  });

  it("derives slotEndsAt from the service duration, not the client", async () => {
    const { booking } = await caller().booking.createDraft(validInput);
    expect(Date.parse(booking.slotEndsAt) - Date.parse(booking.slotStartsAt)).toBe(180 * 60_000);
  });

  it("rejects an unknown service / vehicle / address", async () => {
    await expect(caller().booking.createDraft({ ...validInput, serviceId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller().booking.createDraft({ ...validInput, vehicleId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller().booking.createDraft({ ...validInput, addressId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a vehicle owned by someone else", async () => {
    await expect(
      caller({ vehicle: { ...suv, ownerId: "someone_else" } }).booking.createDraft(validInput)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an address owned by someone else", async () => {
    await expect(
      caller({ ownerOfAddress: "someone_else" }).booking.createDraft(validInput)
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects an unknown add-on id", async () => {
    await expect(
      caller().booking.createDraft({ ...validInput, addOnIds: ["ao_engine", "ao_ghost"] })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.booking.createDraft(validInput)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("applies a percent-off promo code to the total (PRICE-1)", async () => {
    const promos: InMemoryPromoSeed[] = [
      { code: "WELCOME10", percentOff: 10, active: true, expiresAtIso: "2099-01-01T00:00:00Z" },
    ];
    const { booking, breakdown } = await caller({ promos }).booking.createDraft({
      ...validInput,
      promoCode: "welcome10",
    });
    const preDiscount = 380_000 + 40_000;
    expect(breakdown.discounts).toHaveLength(1);
    expect(booking.totalPaise).toBe(preDiscount - Math.round(preDiscount * 0.1));
  });

  it("rejects an unknown promo code", async () => {
    await expect(
      caller().booking.createDraft({ ...validInput, promoCode: "NOPE" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects an expired promo code", async () => {
    const promos: InMemoryPromoSeed[] = [
      { code: "OLD5", percentOff: 5, active: true, expiresAtIso: "2020-01-01T00:00:00Z" },
    ];
    await expect(
      caller({ promos }).booking.createDraft({ ...validInput, promoCode: "OLD5" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects an inactive promo code", async () => {
    const promos: InMemoryPromoSeed[] = [
      { code: "PAUSED", percentOff: 5, active: false, expiresAtIso: "2099-01-01T00:00:00Z" },
    ];
    await expect(
      caller({ promos }).booking.createDraft({ ...validInput, promoCode: "PAUSED" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("applies an active ZONE_SURCHARGE rule for the address's zone (ADM-2)", async () => {
    const priceRules: PriceRule[] = [
      { kind: "ZONE_SURCHARGE", id: "pr_z1", zoneId: "z1", amountPaise: 15_000, active: true },
      { kind: "ZONE_SURCHARGE", id: "pr_z2", zoneId: "z2", amountPaise: 99_000, active: true },
      { kind: "ZONE_SURCHARGE", id: "pr_z3", zoneId: "z1", amountPaise: 50_000, active: false },
    ];
    const { booking, breakdown } = await caller({ priceRules }).booking.createDraft(validInput);
    expect(breakdown.surcharges).toEqual([
      expect.objectContaining({ code: "ZONE_OUT_OF_AREA", amountPaise: 15_000 }),
    ]);
    expect(booking.totalPaise).toBe(380_000 + 40_000 + 15_000);
  });

  it("applies a PEAK_SLOT_SURCHARGE only when the slot falls in its window (ADM-2)", async () => {
    const priceRules: PriceRule[] = [
      {
        kind: "PEAK_SLOT_SURCHARGE",
        id: "pr_peak",
        amountPaise: 20_000,
        appliesFrom: "2026-09-01T00:00:00+05:30",
        appliesTo: "2026-09-02T00:00:00+05:30",
        active: true,
      },
    ];
    const inWindow = await caller({ priceRules }).booking.createDraft(validInput);
    expect(inWindow.booking.totalPaise).toBe(380_000 + 40_000 + 20_000);

    const outOfWindow = await caller({ priceRules }).booking.createDraft({
      ...validInput,
      slotStartsAt: "2026-09-05T09:00:00+05:30",
    });
    expect(outOfWindow.breakdown.surcharges).toEqual([]);
  });

  it("applies a DEMAND_SURGE surcharge when the zone's DEMAND_SURGE_TOGGLE is active and utilization is high (PRICE-2)", async () => {
    const priceRules: PriceRule[] = [{ kind: "DEMAND_SURGE_TOGGLE", id: "pr_surge", zoneId: "z1", active: true }];
    const { breakdown } = await caller({
      priceRules,
      scheduling: {
        activeZoneIds: ["z1"],
        capacityByZone: { z1: 2 },
        assignments: [
          { zoneId: "z1", startsAt: "2026-09-01T08:00:00+05:30", endsAt: "2026-09-01T11:00:00+05:30" },
          { zoneId: "z1", startsAt: "2026-09-01T10:00:00+05:30", endsAt: "2026-09-01T13:00:00+05:30" },
        ],
      },
    }).booking.createDraft(validInput); // slot 09:00-12:00, both existing assignments overlap it → 2/2 = 100% utilization

    expect(breakdown.surcharges).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "DEMAND_SURGE", amountPaise: 95_000 })]),
    );
  });

  it("never applies a DEMAND_SURGE surcharge when the zone's toggle is off, regardless of utilization", async () => {
    const priceRules: PriceRule[] = [{ kind: "DEMAND_SURGE_TOGGLE", id: "pr_surge", zoneId: "z1", active: false }];
    const { breakdown } = await caller({
      priceRules,
      scheduling: {
        activeZoneIds: ["z1"],
        capacityByZone: { z1: 2 },
        assignments: [
          { zoneId: "z1", startsAt: "2026-09-01T08:00:00+05:30", endsAt: "2026-09-01T11:00:00+05:30" },
          { zoneId: "z1", startsAt: "2026-09-01T10:00:00+05:30", endsAt: "2026-09-01T13:00:00+05:30" },
        ],
      },
    }).booking.createDraft(validInput);

    expect(breakdown.surcharges.find((s) => s.code === "DEMAND_SURGE")).toBeUndefined();
  });

  it("does not apply a DEMAND_SURGE surcharge below the 70% utilization floor", async () => {
    const priceRules: PriceRule[] = [{ kind: "DEMAND_SURGE_TOGGLE", id: "pr_surge", zoneId: "z1", active: true }];
    const { breakdown } = await caller({
      priceRules,
      scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 10 } }, // 0 overlapping / 10 capacity = 0%
    }).booking.createDraft(validInput);

    expect(breakdown.surcharges.find((s) => s.code === "DEMAND_SURGE")).toBeUndefined();
  });

  it("applies a wallet credit as a discount line (WAL-4)", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 100_000, reason: "REFERRAL_CREDIT" });

    const { booking, breakdown } = await caller({ wallet }).booking.createDraft({
      ...validInput,
      walletApplyPaise: 100_000,
    });

    expect(breakdown.discounts).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "WALLET_CREDIT", amountPaise: -100_000 })]),
    );
    expect(booking.totalPaise).toBe(380_000 + 40_000 - 100_000);
    expect(booking.walletAppliedPaise).toBe(100_000);
    // createDraft alone never touches the ledger — only confirm does (WAL-4).
    expect(await wallet.balance(CUSTOMER)).toBe(100_000);
  });

  it("caps the applied wallet credit at the customer's actual balance, never the requested amount", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 30_000, reason: "REFERRAL_CREDIT" });

    const { booking } = await caller({ wallet }).booking.createDraft({
      ...validInput,
      walletApplyPaise: 999_999,
    });

    expect(booking.walletAppliedPaise).toBe(30_000);
    expect(booking.totalPaise).toBe(380_000 + 40_000 - 30_000);
  });

  it("ignores a wallet application when the customer has no balance", async () => {
    const { booking } = await caller().booking.createDraft({ ...validInput, walletApplyPaise: 50_000 });
    expect(booking.walletAppliedPaise).toBe(0);
    expect(booking.totalPaise).toBe(380_000 + 40_000);
  });

  it("(SUB-5) redeeming a subscription credit fully discounts the total and reserves the subscription", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({
      customerId: CUSTOMER,
      planId: "plan_1",
      currentPeriodEnd: "2026-10-01T00:00:00Z",
      creditsRemaining: 2,
    });

    const { booking, breakdown } = await caller({ subscription }).booking.createDraft({
      ...validInput,
      useSubscriptionCredit: true,
    });

    expect(booking.totalPaise).toBe(0);
    expect(booking.subscriptionId).toBe(sub.id);
    expect(breakdown.discounts).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "SUBSCRIPTION", amountPaise: -(380_000 + 40_000) })]),
    );
    // the credit itself isn't touched at draft time — only confirm redeems it.
    expect((await subscription.getById(sub.id))!.creditsRemaining).toBe(2);
  });

  it("(SUB-5) is BAD_REQUEST with no active subscription", async () => {
    await expect(
      caller().booking.createDraft({ ...validInput, useSubscriptionCredit: true }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("(SUB-5) is PRECONDITION_FAILED with an active subscription that has no credits left", async () => {
    const subscription = createInMemorySubscriptionRepo();
    await subscription.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 0 });
    await expect(
      caller({ subscription }).booking.createDraft({ ...validInput, useSubscriptionCredit: true }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});

describe("booking.confirm", () => {
  const SLOT_START = "2026-09-01T09:00:00+05:30";
  const NOW_WEEK_BEFORE = Date.parse("2026-08-25T00:00:00+05:30");

  const draft = (over: Partial<Booking> = {}): Booking => ({
    id: "bk_1",
    customerId: CUSTOMER,
    vehicleId: "veh_1",
    addressId: "addr_1",
    serviceItemId: "svc",
    addOnIds: [],
    slotStartsAt: SLOT_START,
    slotEndsAt: new Date(Date.parse(SLOT_START) + 180 * 60_000).toISOString(),
    status: "DRAFT",
    priceTraceId: "pt_x",
    totalPaise: 380_000,
    paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
    createdAt: "2026-08-20T00:00:00Z",
    ...over,
  });

  function caller(opts: {
    booking?: Booking;
    zoneId?: string | null;
    scheduling?: InMemorySchedulingSeed;
    nowMs?: number;
    wallet?: ReturnType<typeof createInMemoryWalletRepo>;
    subscription?: ReturnType<typeof createInMemorySubscriptionRepo>;
  } = {}) {
    return createCaller(
      makeTestContext({
        principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
        now: () => opts.nowMs ?? NOW_WEEK_BEFORE,
        repos: makeTestRepos({
          catalog: createInMemoryCatalogRepo([service], [engineBay]),
          address: createInMemoryAddressRepo([
            { id: "addr_1", ownerId: CUSTOMER, zoneId: opts.zoneId === undefined ? "z1" : opts.zoneId },
          ]),
          scheduling: createInMemorySchedulingRepo(
            opts.scheduling ?? { activeZoneIds: ["z1"], capacityByZone: { z1: 2 } }
          ),
          booking: createInMemoryBookingRepo([opts.booking ?? draft()]),
          ...(opts.wallet ? { wallet: opts.wallet } : {}),
          ...(opts.subscription ? { subscription: opts.subscription } : {}),
        }),
      })
    );
  }

  it("moves a DRAFT to PENDING_PAYMENT when the slot is still bookable", async () => {
    const out = await caller().booking.confirm({ bookingId: "bk_1" });
    expect(out.status).toBe("PENDING_PAYMENT");
  });

  it("pay-after (PAY-3): confirms directly to CONFIRMED where the zone allows it", async () => {
    const out = await caller({
      scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
    }).booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" });
    expect(out.status).toBe("CONFIRMED");
    expect(out.paymentMode).toBe("PAY_AFTER");
  });

  it("pay-after (PAY-3): PRECONDITION_FAILED when the zone does not allow it", async () => {
    await expect(
      caller().booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("(CITY-2) honors the zone's own minLeadTimeMinutes override, not the platform default", async () => {
    // The slot is a week away — comfortably past the 120-minute platform
    // default — but this zone overrides it to an absurdly high value, which
    // must still reject the confirm if the override is actually being read.
    await expect(
      caller({
        scheduling: {
          activeZoneIds: ["z1"],
          capacityByZone: { z1: 2 },
          schedulingConfigByZone: { z1: { minLeadTimeMinutes: 999_999_999 } },
        },
      }).booking.confirm({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("pay-after (WAL-4): debits the wallet by the amount applied at draft time", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 100_000, reason: "REFERRAL_CREDIT" });

    await caller({
      booking: draft({ walletAppliedPaise: 40_000 }),
      scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
      wallet,
    }).booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" });

    expect(await wallet.balance(CUSTOMER)).toBe(60_000);
    expect((await wallet.history(CUSTOMER)).at(-1)).toMatchObject({
      amountPaise: -40_000,
      reason: "CHECKOUT_REDEMPTION",
      refId: "bk_1",
    });
  });

  it("pay-after (WAL-4): CONFLICT if the wallet balance has since dropped below what was applied", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 10_000, reason: "REFERRAL_CREDIT" });

    await expect(
      caller({
        booking: draft({ walletAppliedPaise: 40_000 }),
        scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
        wallet,
      }).booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    // the balance is untouched — a rejected confirm never partially debits.
    expect(await wallet.balance(CUSTOMER)).toBe(10_000);
  });

  it("does not touch the wallet at all when no credit was applied", async () => {
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: CUSTOMER, amountPaise: 100_000, reason: "REFERRAL_CREDIT" });

    await caller({
      scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
      wallet,
    }).booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" });

    expect(await wallet.balance(CUSTOMER)).toBe(100_000);
  });

  it("pay-after (SUB-5): redeems the reserved subscription credit on confirm", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2 });

    await caller({
      booking: draft({ subscriptionId: sub.id, totalPaise: 0 }),
      scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
      subscription,
    }).booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" });

    expect((await subscription.getById(sub.id))!.creditsRemaining).toBe(1);
  });

  it("pay-after (SUB-5): CONFLICT if the subscription has no credits left by confirm time", async () => {
    const subscription = createInMemorySubscriptionRepo();
    const sub = await subscription.create({ customerId: CUSTOMER, planId: "plan_1", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 0 });

    await expect(
      caller({
        booking: draft({ subscriptionId: sub.id, totalPaise: 0 }),
        scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
        subscription,
      }).booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("pay-now is still the default when no paymentMode is passed", async () => {
    const out = await caller({
      scheduling: { activeZoneIds: ["z1"], capacityByZone: { z1: 2 }, payAfterZoneIds: ["z1"] },
    }).booking.confirm({ bookingId: "bk_1" });
    expect(out.status).toBe("PENDING_PAYMENT");
  });

  it("is NOT_FOUND for an unknown or another customer's booking", async () => {
    await expect(caller().booking.confirm({ bookingId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      caller({ booking: draft({ customerId: "someone_else" }) }).booking.confirm({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is CONFLICT when the zone is now at capacity", async () => {
    await expect(
      caller({
        scheduling: {
          activeZoneIds: ["z1"],
          capacityByZone: { z1: 1 },
          assignments: [{ zoneId: "z1", startsAt: SLOT_START, endsAt: draft().slotEndsAt }],
        },
      }).booking.confirm({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("is CONFLICT when the zone is no longer active", async () => {
    await expect(
      caller({ scheduling: { activeZoneIds: [], capacityByZone: { z1: 2 } } }).booking.confirm({
        bookingId: "bk_1",
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("is PRECONDITION_FAILED when the address has no serviceable zone", async () => {
    await expect(
      caller({ zoneId: null }).booking.confirm({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is CONFLICT when the slot is now inside the minimum lead time", async () => {
    const nowMs = Date.parse("2026-09-01T08:00:00+05:30"); // 60 min before the slot (< 120)
    await expect(
      caller({ nowMs }).booking.confirm({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejects re-confirming a booking that is already past DRAFT", async () => {
    await expect(
      caller({ booking: draft({ status: "PENDING_PAYMENT" }) }).booking.confirm({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.booking.confirm({ bookingId: "bk_1" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

describe("booking.get", () => {
  const draft = (over: Partial<Booking> = {}): Booking => ({
    id: "bk_1",
    customerId: CUSTOMER,
    vehicleId: "veh_1",
    addressId: "addr_1",
    serviceItemId: "svc",
    addOnIds: [],
    slotStartsAt: "2026-09-01T09:00:00+05:30",
    slotEndsAt: "2026-09-01T12:00:00+05:30",
    status: "CONFIRMED",
    priceTraceId: "pt_x",
    totalPaise: 380_000,
    paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
    createdAt: "2026-08-20T00:00:00Z",
    ...over,
  });

  function caller(opts: {
    booking?: Booking;
    jobStatusByBooking?: Record<string, string>;
    photos?: PhotoAsset[];
    lastKnownGeo?: { lat: number; lng: number } | null;
    addresses?: Address[];
  } = {}) {
    const booking = opts.booking ?? draft();
    const jobId = "job_1";
    return createCaller(
      makeTestContext({
        principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
        repos: makeTestRepos({
          booking: createInMemoryBookingRepo([booking]),
          photo: createInMemoryPhotoRepo(opts.photos ?? []),
          address: createInMemoryAddressRepo(opts.addresses ?? []),
          job: {
            async listQueueForWorker() {
              return [];
            },
            async getStatusByBookingId(bookingId) {
              return (opts.jobStatusByBooking?.[bookingId] as never) ?? null;
            },
            async getByBookingId(bookingId) {
              const status = opts.jobStatusByBooking?.[bookingId];
              if (!status) return null;
              return {
                id: jobId,
                bookingId,
                workerId: "u_worker",
                status: status as never,
                addressGeo: { lat: 12.9716, lng: 77.5946 },
                addressLine: "x",
                serviceItemId: "svc",
                startedAt: null,
                durationMinutes: null,
                signedOffAt: null,
                lastKnownGeo: opts.lastKnownGeo ?? null,
                lastLocationAt: opts.lastKnownGeo ? "2026-08-27T04:10:00Z" : null,
              };
            },
            async getById() {
              return null;
            },
            async setStatus() {
              throw new Error("not used in booking.get tests");
            },
            async setDurationMinutes() {
              throw new Error("not used in booking.get tests");
            },
            async assignWorker() {
              throw new Error("not used in booking.get tests");
            },
            async recordSignOff() {
              throw new Error("not used in booking.get tests");
            },
            async getCustomerPhoneForSignOffOtp() {
              throw new Error("not used in booking.get tests");
            },
            async updateLocation() {
              throw new Error("not used in booking.get tests");
            },
          },
        }),
      })
    );
  }

  it("returns the booking and null jobStatus before any Job exists", async () => {
    const result = await caller().booking.get({ bookingId: "bk_1" });
    expect(result.booking.status).toBe("CONFIRMED");
    expect(result.jobStatus).toBeNull();
  });

  it("returns the Job's status once one exists for the booking", async () => {
    const result = await caller({ jobStatusByBooking: { bk_1: "IN_PROGRESS" } }).booking.get({
      bookingId: "bk_1",
    });
    expect(result.jobStatus).toBe("IN_PROGRESS");
  });

  it("returns empty before/after photo URL arrays before any Job exists", async () => {
    const result = await caller().booking.get({ bookingId: "bk_1" });
    expect(result.beforePhotoUrls).toEqual([]);
    expect(result.afterPhotoUrls).toEqual([]);
  });

  it("returns before/after photo URLs (TRK-2) once the worker has captured them", async () => {
    const photos: PhotoAsset[] = [
      {
        id: "p_1",
        jobId: "job_1",
        kind: "BEFORE",
        angle: "FRONT",
        storageKey: "photos/job_1/before-front.jpg",
        sha256: "a".repeat(64),
        capturedAt: "2026-08-27T04:05:00Z",
      },
      {
        id: "p_2",
        jobId: "job_1",
        kind: "AFTER",
        angle: "FRONT",
        storageKey: "photos/job_1/after-front.jpg",
        sha256: "b".repeat(64),
        capturedAt: "2026-08-27T05:05:00Z",
      },
    ];
    const result = await caller({ jobStatusByBooking: { bk_1: "IN_PROGRESS" }, photos }).booking.get({
      bookingId: "bk_1",
    });
    expect(result.beforePhotoUrls).toEqual([expect.stringContaining("photos/job_1/before-front.jpg")]);
    expect(result.afterPhotoUrls).toEqual([expect.stringContaining("photos/job_1/after-front.jpg")]);
  });

  it("is NOT_FOUND for an unknown or another customer's booking", async () => {
    await expect(caller().booking.get({ bookingId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      caller({ booking: draft({ customerId: "someone_else" }) }).booking.get({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.booking.get({ bookingId: "bk_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("(GPS-3) surfaces the job's last-known position, null until one exists", async () => {
    const withoutPosition = await caller({ jobStatusByBooking: { bk_1: "EN_ROUTE" } }).booking.get({ bookingId: "bk_1" });
    expect(withoutPosition.lastKnownGeo).toBeNull();

    const withPosition = await caller({
      jobStatusByBooking: { bk_1: "EN_ROUTE" },
      lastKnownGeo: { lat: 12.9, lng: 77.6 },
    }).booking.get({ bookingId: "bk_1" });
    expect(withPosition.lastKnownGeo).toEqual({ lat: 12.9, lng: 77.6 });
    expect(withPosition.lastLocationAt).toBe("2026-08-27T04:10:00Z");
  });

  it("(GPS-5) surfaces the booking address's geo as the tracking destination", async () => {
    const address: Address = {
      id: "addr_1",
      ownerId: CUSTOMER,
      line: "Prestige Lakeside Habitat",
      pincode: "560087",
      geo: { lat: 12.9716, lng: 77.5946 },
      zoneId: "z1",
      createdAt: "2026-08-01T00:00:00Z",
    };
    const result = await caller({ addresses: [address] }).booking.get({ bookingId: "bk_1" });
    expect(result.destinationGeo).toEqual({ lat: 12.9716, lng: 77.5946 });
  });

  it("(GPS-5) is null when the booking's address can't be resolved", async () => {
    const result = await caller().booking.get({ bookingId: "bk_1" });
    expect(result.destinationGeo).toBeNull();
  });
});

describe("booking.channelFor", () => {
  function caller(opts: { booking?: Booking } = {}) {
    const booking = opts.booking ?? {
      id: "bk_1",
      customerId: CUSTOMER,
      vehicleId: "veh_1",
      addressId: "addr_1",
      serviceItemId: "svc",
      addOnIds: [],
      slotStartsAt: "2026-09-01T09:00:00+05:30",
      slotEndsAt: "2026-09-01T12:00:00+05:30",
      status: "CONFIRMED" as const,
      priceTraceId: "pt_x",
      totalPaise: 380_000,
      paymentMode: "PAY_NOW" as const,
      walletAppliedPaise: 0,
      createdAt: "2026-08-20T00:00:00Z",
    };
    return createCaller(
      makeTestContext({
        principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
        repos: makeTestRepos({ booking: createInMemoryBookingRepo([booking]) }),
      })
    );
  }

  it("returns the same channel name job.updateLocation publishes on", async () => {
    const result = await caller().booking.channelFor({ bookingId: "bk_1" });
    expect(result).toEqual({ channel: "booking:bk_1" });
  });

  it("is NOT_FOUND for an unknown or another customer's booking", async () => {
    await expect(caller().booking.channelFor({ bookingId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.booking.channelFor({ bookingId: "bk_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
