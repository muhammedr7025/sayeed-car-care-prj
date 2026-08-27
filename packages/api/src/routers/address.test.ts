import { describe, it, expect } from "vitest";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryZoneRepo, createInMemoryWaitlistRepo } from "../repos";
import type { ZoneRecord } from "@sayyed/types";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";

const zoneSquare = [
  { lat: 12.9, lng: 77.7 },
  { lat: 13.0, lng: 77.7 },
  { lat: 13.0, lng: 77.8 },
  { lat: 12.9, lng: 77.8 },
];

const validInput = {
  line: "Prestige Lakeside Habitat, Tower 4",
  pincode: "560087",
  geo: { lat: 12.95, lng: 77.75 },
};

function caller(zones: ZoneRecord[] = [{ id: "z1", active: true, geofence: zoneSquare }]) {
  const waitlist = createInMemoryWaitlistRepo();
  const api = createCaller(
    makeTestContext({
      principal: { userId: CUSTOMER, role: "customer", zoneIds: [] },
      repos: makeTestRepos({ zone: createInMemoryZoneRepo(zones), waitlist }),
    })
  );
  return { api, waitlist };
}

describe("address.create", () => {
  it("resolves the zone and marks the address serviceable", async () => {
    const { api } = caller();
    const result = await api.address.create(validInput);
    expect(result.serviceable).toBe(true);
    expect(result.address.zoneId).toBe("z1");
    expect(result.address.ownerId).toBe(CUSTOMER);
  });

  it("saves an unserviceable address with zoneId null and captures a waitlist lead", async () => {
    const { api, waitlist } = caller([]);
    const result = await api.address.create({ ...validInput, geo: { lat: 0, lng: 0 } });
    expect(result.serviceable).toBe(false);
    expect(result.address.zoneId).toBeNull();
    expect(waitlist.leads).toEqual([{ customerId: CUSTOMER, pincode: "560087", lat: 0, lng: 0 }]);
  });

  it("does not add a waitlist lead for a serviceable address", async () => {
    const { api, waitlist } = caller();
    await api.address.create(validInput);
    expect(waitlist.leads).toEqual([]);
  });

  it("skips inactive zones when resolving", async () => {
    const { api } = caller([{ id: "z1", active: false, geofence: zoneSquare }]);
    const result = await api.address.create(validInput);
    expect(result.serviceable).toBe(false);
  });

  it("validates the input via AddressSchema", async () => {
    const { api } = caller();
    await expect(api.address.create({ ...validInput, pincode: "5600" })).rejects.toThrow();
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.address.create(validInput)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("address.list", () => {
  it("returns only the caller's own addresses, not another customer's", async () => {
    const repos = makeTestRepos({
      zone: createInMemoryZoneRepo([{ id: "z1", active: true, geofence: zoneSquare }]),
    });
    const mine = createCaller(
      makeTestContext({ principal: { userId: CUSTOMER, role: "customer", zoneIds: [] }, repos })
    );
    const theirs = createCaller(
      makeTestContext({ principal: { userId: "u_other", role: "customer", zoneIds: [] }, repos })
    );

    await mine.address.create(validInput);
    await mine.address.create({ ...validInput, line: "Second address" });
    await theirs.address.create(validInput);

    const myAddresses = await mine.address.list();
    expect(myAddresses).toHaveLength(2);
    expect(myAddresses.every((a) => a.ownerId === CUSTOMER)).toBe(true);
    expect(await theirs.address.list()).toHaveLength(1);
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.address.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
