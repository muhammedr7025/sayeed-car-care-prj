import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import type { Booking } from "@sayyed/types";
import { handleRazorpayWebhook } from "./razorpay";
import { createInMemoryBookingRepo, createInMemoryWalletRepo } from "../repos";
import { makeTestRepos } from "../testing";

const WEBHOOK_SECRET = "whsec_test";
const sign = (body: string) => createHmac("sha256", WEBHOOK_SECRET).update(body, "utf8").digest("hex");

const capturedEvent = (bookingId: string) =>
  JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { notes: { bookingId } } } },
  });

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: "u1",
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

describe("handleRazorpayWebhook", () => {
  it("rejects a missing signature", async () => {
    const repos = makeTestRepos();
    const result = await handleRazorpayWebhook({
      rawBody: capturedEvent("bk_1"),
      signature: null,
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });
    expect(result).toEqual({ ok: false, status: 400, error: "missing signature" });
  });

  it("rejects a tampered / invalid signature", async () => {
    const repos = makeTestRepos();
    const rawBody = capturedEvent("bk_1");
    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody + "tampered"),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });
    expect(result).toEqual({ ok: false, status: 400, error: "invalid signature" });
  });

  it("rejects a missing event id", async () => {
    const repos = makeTestRepos();
    const rawBody = capturedEvent("bk_1");
    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: null,
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });
    expect(result).toEqual({ ok: false, status: 400, error: "missing event id" });
  });

  it("confirms a PENDING_PAYMENT booking on payment.captured", async () => {
    const bookingRepo = createInMemoryBookingRepo([booking()]);
    const repos = makeTestRepos({ booking: bookingRepo });
    const rawBody = capturedEvent("bk_1");

    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });

    expect(result).toEqual({ ok: true, processed: true });
    expect((await bookingRepo.getById("bk_1"))?.status).toBe("CONFIRMED");
  });

  it("(WAL-4) debits the wallet by the amount applied at draft time once payment is captured", async () => {
    const bookingRepo = createInMemoryBookingRepo([booking({ walletAppliedPaise: 25_000 })]);
    const wallet = createInMemoryWalletRepo();
    await wallet.credit({ customerId: "u1", amountPaise: 25_000, reason: "REFERRAL_CREDIT" });
    const repos = makeTestRepos({ booking: bookingRepo, wallet });
    const rawBody = capturedEvent("bk_1");

    await handleRazorpayWebhook({ rawBody, signature: sign(rawBody), eventId: "evt_1", webhookSecret: WEBHOOK_SECRET, repos });

    expect(await wallet.balance("u1")).toBe(0);
  });

  it("(WAL-4) still confirms the booking even if the wallet debit fails — the customer already paid", async () => {
    // no credit on the wallet at all — the debit will fail with InsufficientWalletBalanceError.
    const bookingRepo = createInMemoryBookingRepo([booking({ walletAppliedPaise: 25_000 })]);
    const wallet = createInMemoryWalletRepo();
    const repos = makeTestRepos({ booking: bookingRepo, wallet });
    const rawBody = capturedEvent("bk_1");

    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });

    expect(result).toEqual({ ok: true, processed: true });
    expect((await bookingRepo.getById("bk_1"))?.status).toBe("CONFIRMED");
  });

  it("does not re-apply a replayed event id", async () => {
    const bookingRepo = createInMemoryBookingRepo([booking()]);
    const repos = makeTestRepos({ booking: bookingRepo });
    const rawBody = capturedEvent("bk_1");
    const args = {
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    };

    await handleRazorpayWebhook(args);
    const replay = await handleRazorpayWebhook(args);

    expect(replay).toEqual({ ok: true, processed: false });
    expect((await bookingRepo.getById("bk_1"))?.status).toBe("CONFIRMED");
  });

  it("no-ops for an unknown booking id (does not throw)", async () => {
    const repos = makeTestRepos();
    const rawBody = capturedEvent("nope");
    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });
    expect(result).toEqual({ ok: true, processed: true });
  });

  it("no-ops for an irrelevant event type", async () => {
    const bookingRepo = createInMemoryBookingRepo([booking()]);
    const repos = makeTestRepos({ booking: bookingRepo });
    const rawBody = JSON.stringify({ event: "payment.failed", payload: {} });

    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });

    expect(result).toEqual({ ok: true, processed: true });
    expect((await bookingRepo.getById("bk_1"))?.status).toBe("PENDING_PAYMENT");
  });

  it("no-ops for a booking already CONFIRMED (defense in depth)", async () => {
    const bookingRepo = createInMemoryBookingRepo([booking({ status: "CONFIRMED" })]);
    const repos = makeTestRepos({ booking: bookingRepo });
    const rawBody = capturedEvent("bk_1");

    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });

    expect(result).toEqual({ ok: true, processed: true });
    expect((await bookingRepo.getById("bk_1"))?.status).toBe("CONFIRMED");
  });

  it("rejects an invalid JSON body even with a valid signature", async () => {
    const repos = makeTestRepos();
    const rawBody = "not json";
    const result = await handleRazorpayWebhook({
      rawBody,
      signature: sign(rawBody),
      eventId: "evt_1",
      webhookSecret: WEBHOOK_SECRET,
      repos,
    });
    expect(result).toEqual({ ok: false, status: 400, error: "invalid JSON body" });
  });
});
