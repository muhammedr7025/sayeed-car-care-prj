import { describe, it, expect, vi } from "vitest";
import { buildWhatsAppRequest, createWhatsAppNotificationSender } from "./whatsapp";

describe("buildWhatsAppRequest", () => {
  it("maps the event to its template name and includes the recipient", () => {
    const req = buildWhatsAppRequest("PNID_1", { to: "+919886124821", event: "BOOKING_CONFIRMED", payload: {} });
    expect(req.url).toBe("https://graph.facebook.com/v20.0/PNID_1/messages");
    expect(req.body.to).toBe("+919886124821");
    expect(req.body.template.name).toBe("booking_confirmed");
    expect(req.body.messaging_product).toBe("whatsapp");
  });

  it("maps every NotificationEvent to a distinct template name", () => {
    const events = [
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
      "MARKETING_CAMPAIGN",
    ] as const;
    const names = events.map((event) => buildWhatsAppRequest("p", { to: "+91", event, payload: {} }).body.template.name);
    expect(new Set(names).size).toBe(events.length);
  });

  it("includes payload values as sorted-by-key template parameters", () => {
    const req = buildWhatsAppRequest("p", {
      to: "+91",
      event: "INVOICE_READY",
      payload: { invoiceNumber: "INV/2026-27/000001", amountPaise: 50000 },
    });
    expect(req.body.template.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "50000" }, { type: "text", text: "INV/2026-27/000001" }] },
    ]);
  });

  it("omits components entirely for an empty payload", () => {
    const req = buildWhatsAppRequest("p", { to: "+91", event: "WORKER_EN_ROUTE", payload: {} });
    expect(req.body.template.components).toEqual([]);
  });
});

describe("createWhatsAppNotificationSender", () => {
  function sender(opts: { resolvePhone?: (bookingId: string) => Promise<string | null>; fetchImpl?: typeof fetch } = {}) {
    return createWhatsAppNotificationSender({
      accessToken: "token_123",
      phoneNumberId: "PNID_1",
      resolvePhone: opts.resolvePhone ?? (async () => "+919886124821"),
      fetchImpl: opts.fetchImpl,
    });
  }

  it("POSTs the built request with a Bearer auth header", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    await sender({ fetchImpl }).send({
      event: "BOOKING_CONFIRMED",
      channels: ["WHATSAPP", "EMAIL"],
      bookingId: "bk_1",
      payload: {},
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v20.0/PNID_1/messages");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer token_123");
    expect(JSON.parse(init.body as string).to).toBe("+919886124821");
  });

  it("is a no-op when WHATSAPP isn't among the requested channels", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    await sender({ fetchImpl }).send({ event: "BOOKING_CONFIRMED", channels: ["EMAIL"], bookingId: "bk_1", payload: {} });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is a no-op when the booking has no phone on file", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    await sender({ fetchImpl, resolvePhone: async () => null }).send({
      event: "BOOKING_CONFIRMED",
      channels: ["WHATSAPP"],
      bookingId: "bk_1",
      payload: {},
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("throws when the WhatsApp API responds with a non-2xx status", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 }));
    await expect(
      sender({ fetchImpl }).send({ event: "BOOKING_CONFIRMED", channels: ["WHATSAPP"], bookingId: "bk_1", payload: {} }),
    ).rejects.toThrow(/401/);
  });
});
