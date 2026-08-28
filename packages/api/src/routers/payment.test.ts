import { describe, it, expect, vi } from "vitest";
import type { Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryBookingRepo } from "../repos";
import type { PaymentServices } from "../context";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: CUSTOMER,
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-09-01T09:00:00+05:30",
  slotEndsAt: "2026-09-01T12:00:00+05:30",
  status: "PENDING_PAYMENT",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
  ...over,
});

function caller(opts: { booking?: Booking; payments?: PaymentServices | null } = {}) {
  return createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      payments:
        opts.payments === undefined
          ? { createOrder: vi.fn().mockResolvedValue({ id: "order_1" }), keyId: "rzp_test_key" }
          : opts.payments,
      repos: makeTestRepos({ booking: createInMemoryBookingRepo([opts.booking ?? booking()]) }),
    })
  );
}

describe("payment.createOrder", () => {
  it("creates an order for the booking's exact total and returns the public key", async () => {
    const createOrder = vi.fn().mockResolvedValue({ id: "order_1" });
    const out = await caller({ payments: { createOrder, keyId: "rzp_test_key" } }).payment.createOrder({
      bookingId: "bk_1",
    });

    expect(createOrder).toHaveBeenCalledWith({
      amount: 380_000,
      currency: "INR",
      receipt: "bk_1",
      notes: { bookingId: "bk_1" },
    });
    expect(out).toEqual({
      orderId: "order_1",
      amountPaise: 380_000,
      currency: "INR",
      keyId: "rzp_test_key",
    });
  });

  it("is NOT_FOUND for an unknown or another customer's booking", async () => {
    await expect(caller().payment.createOrder({ bookingId: "nope" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller({ booking: booking({ customerId: "someone_else" }) }).payment.createOrder({
        bookingId: "bk_1",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is PRECONDITION_FAILED unless the booking is PENDING_PAYMENT", async () => {
    await expect(
      caller({ booking: booking({ status: "DRAFT" }) }).payment.createOrder({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is NOT_IMPLEMENTED when payments are not configured", async () => {
    await expect(
      caller({ payments: null }).payment.createOrder({ bookingId: "bk_1" })
    ).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.payment.createOrder({ bookingId: "bk_1" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
