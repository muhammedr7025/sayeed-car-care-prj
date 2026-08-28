import { describe, it, expect } from "vitest";
import type { Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryBookingRepo, createInMemoryTipRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: CUSTOMER,
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  slotEndsAt: "2026-08-27T12:00:00+05:30",
  status: "COMPLETED",
  priceTraceId: "pt_x",
  totalPaise: 3800_00,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
  ...over,
});

function caller(opts: { booking?: Booking } = {}) {
  const tipRepo = createInMemoryTipRepo();
  const api = createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      repos: makeTestRepos({
        booking: createInMemoryBookingRepo([opts.booking ?? booking()]),
        tip: tipRepo,
      }),
    }),
  );
  return { api, tipRepo };
}

describe("tip.forBooking", () => {
  it("returns no tip and the suggested presets for a fresh completed booking", async () => {
    const { api } = caller();
    const res = await api.tip.forBooking({ bookingId: "bk_1" });
    expect(res.tip).toBeNull();
    expect(res.presets).toEqual([380_00, 570_00, 760_00]);
    expect(res.maxPaise).toBe(200_000);
  });

  it("is NOT_FOUND for another customer's booking", async () => {
    const { api } = caller({ booking: booking({ customerId: "someone_else" }) });
    await expect(api.tip.forBooking({ bookingId: "bk_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("tip.add", () => {
  it("records a custom tip as its own line", async () => {
    const { api, tipRepo } = caller();
    const res = await api.tip.add({ bookingId: "bk_1", amountPaise: 250_00 });
    expect(res).toMatchObject({ recorded: true, tip: { bookingId: "bk_1", amountPaise: 250_00 } });
    expect(tipRepo.tips).toHaveLength(1);
    expect((await api.tip.forBooking({ bookingId: "bk_1" })).tip?.amountPaise).toBe(250_00);
  });

  it("treats a zero tip as a valid no-op, writing nothing", async () => {
    const { api, tipRepo } = caller();
    const res = await api.tip.add({ bookingId: "bk_1", amountPaise: 0 });
    expect(res).toEqual({ recorded: false, tip: null });
    expect(tipRepo.tips).toHaveLength(0);
  });

  it("rejects a second tip on the same booking with CONFLICT", async () => {
    const { api } = caller();
    await api.tip.add({ bookingId: "bk_1", amountPaise: 100_00 });
    await expect(api.tip.add({ bookingId: "bk_1", amountPaise: 100_00 })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects a tip above the cap at the schema", async () => {
    const { api } = caller();
    await expect(api.tip.add({ bookingId: "bk_1", amountPaise: 200_001 })).rejects.toThrow();
  });

  it("is PRECONDITION_FAILED before the service is complete", async () => {
    const { api } = caller({ booking: booking({ status: "IN_SERVICE" }) });
    await expect(api.tip.add({ bookingId: "bk_1", amountPaise: 100_00 })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is NOT_FOUND for another customer's booking", async () => {
    const { api } = caller({ booking: booking({ customerId: "someone_else" }) });
    await expect(api.tip.add({ bookingId: "bk_1", amountPaise: 100_00 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.tip.add({ bookingId: "bk_1", amountPaise: 100_00 })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
