import { describe, it, expect } from "vitest";
import type { Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryBookingRepo, createInMemoryNpsRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";

const draft = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: CUSTOMER,
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-09-01T09:00:00+05:30",
  slotEndsAt: "2026-09-01T12:00:00+05:30",
  status: "COMPLETED",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
  ...over,
});

function caller(opts: { booking?: Booking; nps?: ReturnType<typeof createInMemoryNpsRepo> } = {}) {
  return createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      repos: makeTestRepos({
        booking: createInMemoryBookingRepo([opts.booking ?? draft()]),
        nps: opts.nps ?? createInMemoryNpsRepo(),
      }),
    })
  );
}

describe("nps.submit", () => {
  it("records a response for a completed booking", async () => {
    const response = await caller().nps.submit({ bookingId: "bk_1", score: 9 });
    expect(response).toMatchObject({ bookingId: "bk_1", customerId: CUSTOMER, score: 9 });
  });

  it("rejects a booking that isn't COMPLETED", async () => {
    await expect(
      caller({ booking: draft({ status: "CONFIRMED" }) }).nps.submit({ bookingId: "bk_1", score: 9 })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is CONFLICT on a second submission for the same booking", async () => {
    const api = caller();
    await api.nps.submit({ bookingId: "bk_1", score: 9 });
    await expect(api.nps.submit({ bookingId: "bk_1", score: 3 })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("is NOT_FOUND for another customer's booking", async () => {
    await expect(
      caller({ booking: draft({ customerId: "someone_else" }) }).nps.submit({ bookingId: "bk_1", score: 9 })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.nps.submit({ bookingId: "bk_1", score: 9 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("nps.forBooking", () => {
  it("returns null before a response exists, then the response after", async () => {
    const api = caller();
    expect(await api.nps.forBooking({ bookingId: "bk_1" })).toBeNull();
    await api.nps.submit({ bookingId: "bk_1", score: 8 });
    expect(await api.nps.forBooking({ bookingId: "bk_1" })).toMatchObject({ score: 8 });
  });
});

describe("nps.score", () => {
  function adminCaller(nps: ReturnType<typeof createInMemoryNpsRepo>) {
    return createCaller(
      makeTestContext({
        principal: { userId: "u_admin", role: "admin", zoneIds: [] },
        repos: makeTestRepos({ nps }),
      })
    );
  }

  it("aggregates via computeNpsScore over the requested range", async () => {
    const nps = createInMemoryNpsRepo([
      { id: "n1", bookingId: "b1", customerId: "c1", score: 10, createdAt: "2026-08-15T00:00:00Z" },
      { id: "n2", bookingId: "b2", customerId: "c2", score: 3, createdAt: "2026-08-16T00:00:00Z" },
      { id: "n3", bookingId: "b3", customerId: "c3", score: 9, createdAt: "2020-01-01T00:00:00Z" }, // out of range
    ]);
    const result = await adminCaller(nps).nps.score({ from: "2026-08-01T00:00:00Z", to: "2026-09-01T00:00:00Z" });
    expect(result).toEqual({ promoters: 1, passives: 0, detractors: 1, npsScore: 0 });
  });

  it("rejects to <= from", async () => {
    await expect(
      adminCaller(createInMemoryNpsRepo()).nps.score({ from: "2026-09-02T00:00:00Z", to: "2026-09-01T00:00:00Z" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is FORBIDDEN for a customer token", async () => {
    const customer = createCaller(
      makeTestContext({ principal: { userId: CUSTOMER, role: "customer", zoneIds: [] }, repos: makeTestRepos() })
    );
    await expect(
      customer.nps.score({ from: "2026-08-01T00:00:00Z", to: "2026-09-01T00:00:00Z" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
