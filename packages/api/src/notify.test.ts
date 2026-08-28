import { describe, it, expect, vi } from "vitest";
import type { Booking, NotificationEvent } from "@sayyed/types";
import { notify } from "./notify";
import { appRouter, createCallerFactory } from "./index";
import { makeTestContext, makeTestRepos } from "./testing";
import {
  createInMemoryNotificationRepo,
  createInMemoryBookingRepo,
  createInMemoryAddressRepo,
} from "./repos";

const createCaller = createCallerFactory(appRouter);

describe("notify (NOTIF-1)", () => {
  it("records the event and dispatches to the sender exactly once", async () => {
    const notification = createInMemoryNotificationRepo();
    const send = vi.fn();
    const ctx = { repos: makeTestRepos({ notification }), notificationSender: { send } };

    await notify(ctx, "BOOKING_CONFIRMED", "bk_1", { x: 1 });
    await notify(ctx, "BOOKING_CONFIRMED", "bk_1", { x: 1 }); // retry / second code path

    expect(notification.records).toHaveLength(1);
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ event: "BOOKING_CONFIRMED", bookingId: "bk_1", channels: ["WHATSAPP", "EMAIL"] })
    );
  });

  it("keeps distinct events for the same booking separate", async () => {
    const notification = createInMemoryNotificationRepo();
    const ctx = { repos: makeTestRepos({ notification }), notificationSender: { send: vi.fn() } };
    await notify(ctx, "BOOKING_CONFIRMED", "bk_1");
    await notify(ctx, "SERVICE_COMPLETED", "bk_1");
    expect(notification.records.map((r) => r.event)).toEqual(["BOOKING_CONFIRMED", "SERVICE_COMPLETED"]);
  });

  it("is a no-op when no sender is wired but still records the outbox row", async () => {
    const notification = createInMemoryNotificationRepo();
    await notify({ repos: makeTestRepos({ notification }), notificationSender: null }, "SERVICE_COMPLETED", "bk_9");
    expect(notification.records).toHaveLength(1);
  });

  it("(WA-1) every PRD §8.11 event is a valid, dedupe-safe outbox event", async () => {
    const events: NotificationEvent[] = [
      "BOOKING_CONFIRMED",
      "BOOKING_REMINDER_T1_DAY",
      "BOOKING_REMINDER_T1_HOUR",
      "WORKER_EN_ROUTE",
      "WORKER_ARRIVED",
      "ADDITIONAL_WORK_REQUESTED",
      "SERVICE_COMPLETED",
      "INVOICE_READY",
      "SUBSCRIPTION_RENEWAL",
      "WIN_BACK",
    ];
    const notification = createInMemoryNotificationRepo();
    const send = vi.fn();
    const ctx = { repos: makeTestRepos({ notification }), notificationSender: { send } };

    for (const event of events) {
      await notify(ctx, event, "bk_multi");
      await notify(ctx, event, "bk_multi"); // each one, retried, still fires once
    }

    expect(notification.records.map((r) => r.event)).toEqual(events);
    expect(send).toHaveBeenCalledTimes(events.length);
  });
});

describe("booking.confirm fires BOOKING_CONFIRMED (NOTIF-1)", () => {
  const booking: Booking = {
    id: "bk_1",
    customerId: "u_cust",
    vehicleId: "veh_1",
    addressId: "addr_1",
    serviceItemId: "svc",
    addOnIds: [],
    slotStartsAt: "2026-09-01T09:00:00+05:30",
    slotEndsAt: "2026-09-01T12:00:00+05:30",
    status: "DRAFT",
    priceTraceId: "pt_x",
    totalPaise: 380_000,
    paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
    createdAt: "2026-08-20T00:00:00Z",
  };

  it("fires once on the pay-after path", async () => {
    const notification = createInMemoryNotificationRepo();
    const send = vi.fn();
    const { createInMemoryCatalogRepo, createInMemorySchedulingRepo } = await import("./repos");
    const api = createCaller(
      makeTestContext({
        principal: { userId: "u_cust", role: "customer", zoneIds: [] },
        now: () => Date.parse("2026-08-25T00:00:00+05:30"),
        notificationSender: { send },
        repos: makeTestRepos({
          booking: createInMemoryBookingRepo([booking]),
          notification,
          catalog: createInMemoryCatalogRepo([
            {
              id: "svc",
              name: "Full Detailing",
              tier: "FULL_DETAILING",
              description: "",
              durationMinutes: 180,
              inclusions: [],
              samplePhotoStorageKeys: [],
              basePriceBySegment: { HATCHBACK: 1, SEDAN: 1, SUV: 1, LUXURY: 1 },
              active: true,
              createdAt: "2026-08-01T00:00:00Z",
            },
          ]),
          address: createInMemoryAddressRepo([{ id: "addr_1", ownerId: "u_cust", zoneId: "z1" }]),
          scheduling: createInMemorySchedulingRepo({
            activeZoneIds: ["z1"],
            capacityByZone: { z1: 5 },
            payAfterZoneIds: ["z1"],
          }),
        }),
      })
    );

    const out = await api.booking.confirm({ bookingId: "bk_1", paymentMode: "PAY_AFTER" });
    expect(out.status).toBe("CONFIRMED");
    expect(notification.records.map((r) => r.event)).toEqual(["BOOKING_CONFIRMED"]);
    expect(send).toHaveBeenCalledOnce();
  });
});
