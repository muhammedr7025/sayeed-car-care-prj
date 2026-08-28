import { describe, it, expect, vi } from "vitest";
import type { ServiceCatalogItem, AddOn, Vehicle, Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryCatalogRepo,
  createInMemoryVehicleRepo,
  createInMemoryBookingRepo,
  createInMemoryInvoiceRepo,
  createInMemoryNotificationRepo,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";
const NOW = Date.parse("2026-08-27T10:00:00Z"); // FY 2026-27

const service: ServiceCatalogItem = {
  id: "svc",
  name: "Full Detailing",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 180,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 354_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const addOn: AddOn = {
  id: "ao_engine",
  name: "Engine bay clean",
  description: "",
  pricePaise: 47_200,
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

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: CUSTOMER,
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: ["ao_engine"],
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  slotEndsAt: "2026-08-27T12:00:00+05:30",
  status: "COMPLETED",
  priceTraceId: "pt_x",
  totalPaise: 401_200,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
  ...over,
});

function caller(opts: {
  booking?: Booking;
  delivery?: ReturnType<typeof vi.fn>;
  notification?: ReturnType<typeof createInMemoryNotificationRepo>;
} = {}) {
  const invoiceRepo = createInMemoryInvoiceRepo();
  const deliver = opts.delivery ?? vi.fn();
  const notification = opts.notification ?? createInMemoryNotificationRepo();
  const api = createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      now: () => NOW,
      invoiceDelivery: { deliver },
      repos: makeTestRepos({
        catalog: createInMemoryCatalogRepo([service], [addOn]),
        vehicle: createInMemoryVehicleRepo([suv]),
        booking: createInMemoryBookingRepo([opts.booking ?? booking()]),
        invoice: invoiceRepo,
        notification,
      }),
    })
  );
  return { api, invoiceRepo, deliver, notification };
}

describe("invoice.forBooking", () => {
  it("issues a reconciling GST invoice with a FY-scoped number and a real PDF", async () => {
    const { api, deliver } = caller();
    const { invoice, pdfBase64 } = await api.invoice.forBooking({ bookingId: "bk_1" });

    expect(invoice.number).toBe("INV/2026-27/000001");
    // Line items reconcile to totalPaise (InvoiceSchema's own refine would
    // have thrown otherwise) — and there's a line per booking line.
    expect(invoice.lineItems.map((l) => l.label)).toEqual(["Full Detailing (SUV)", "Engine bay clean"]);
    // Intra-state: CGST + SGST, no IGST.
    expect(invoice.lineItems.every((l) => l.igstPaise === 0 && l.cgstPaise === l.sgstPaise)).toBe(true);
    // Backed out of the GST-inclusive prices (354000 / 1.18 = 300000).
    expect(invoice.lineItems[0]!.taxableValuePaise).toBe(300_000);

    const pdf = Buffer.from(pdfBase64, "base64").toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("INV/2026-27/000001");
    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({ invoiceNumber: "INV/2026-27/000001", bookingId: "bk_1" })
    );
  });

  it("is idempotent — a second call returns the same stored invoice, no new number", async () => {
    const { api, invoiceRepo, deliver } = caller();
    const first = await api.invoice.forBooking({ bookingId: "bk_1" });
    deliver.mockClear();
    const second = await api.invoice.forBooking({ bookingId: "bk_1" });

    expect(second.invoice.number).toBe(first.invoice.number);
    expect(invoiceRepo.invoices).toHaveLength(1);
    expect(deliver).not.toHaveBeenCalled();
  });

  it("(WA-3) fires INVOICE_READY once on first generation, not again on the idempotent second call", async () => {
    const { api, notification } = caller();
    await api.invoice.forBooking({ bookingId: "bk_1" });
    await api.invoice.forBooking({ bookingId: "bk_1" });

    expect(notification.records).toEqual([expect.objectContaining({ dedupeKey: "bk_1:INVOICE_READY" })]);
  });

  it("persists the invoice with a placeholder pdfStorageKey (INF-7)", async () => {
    const { api, invoiceRepo } = caller();
    await api.invoice.forBooking({ bookingId: "bk_1" });
    expect(invoiceRepo.invoices[0]!.pdfStorageKey).toBe("invoices/bk_1/INV-2026-27-000001.pdf");
  });

  it("is PRECONDITION_FAILED when the booking is not COMPLETED", async () => {
    const { api } = caller({ booking: booking({ status: "IN_SERVICE" }) });
    await expect(api.invoice.forBooking({ bookingId: "bk_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is NOT_FOUND for an unknown or another customer's booking", async () => {
    const { api } = caller({ booking: booking({ customerId: "someone_else" }) });
    await expect(api.invoice.forBooking({ bookingId: "bk_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.invoice.forBooking({ bookingId: "bk_1" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
