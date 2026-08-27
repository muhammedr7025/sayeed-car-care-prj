import { describe, it, expect } from "vitest";
import type { ServiceCatalogItem, AddOn, Vehicle } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryCatalogRepo,
  createInMemoryVehicleRepo,
  createInMemoryAddressRepo,
  createInMemoryBookingRepo,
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

function caller(over: { vehicle?: Vehicle; ownerOfAddress?: string } = {}) {
  const vehicle = over.vehicle ?? suv;
  return createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      repos: makeTestRepos({
        catalog: createInMemoryCatalogRepo([service], [engineBay]),
        vehicle: createInMemoryVehicleRepo([vehicle]),
        address: createInMemoryAddressRepo([
          { id: "addr_1", ownerId: over.ownerOfAddress ?? CUSTOMER, zoneId: "z1" },
        ]),
        booking: createInMemoryBookingRepo(),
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
});
