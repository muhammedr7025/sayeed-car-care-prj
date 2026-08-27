import { describe, it, expect } from "vitest";
import type { Vehicle } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import type { Context } from "../context";
import {
  createInMemoryVehicleRepo,
  createInMemoryCatalogRepo,
  createInMemorySchedulingRepo,
} from "../repos";
import { makeTestContext } from "../testing";

const createCaller = createCallerFactory(appRouter);

const OWNER = "u_owner";

function ctx(
  seed: Vehicle[] = [],
  principal: Context["principal"] = { userId: OWNER, role: "customer", zoneIds: [] }
): Context {
  return makeTestContext({
    principal,
    repos: {
      vehicle: createInMemoryVehicleRepo(seed),
      catalog: createInMemoryCatalogRepo(),
      scheduling: createInMemorySchedulingRepo(),
    },
  });
}

const luxurySuv = {
  segment: "LUXURY" as const,
  make: "BMW",
  model: "X5",
  plate: "KA01AB1234",
  fuelType: "DIESEL" as const,
  photoStorageKeys: [],
};

describe("vehicle router", () => {
  it("add then list returns the owner's vehicle with a generated id", async () => {
    const caller = createCaller(ctx());
    const created = await caller.vehicle.add(luxurySuv);
    expect(created.id).toBeTruthy();
    expect(created.ownerId).toBe(OWNER);
    expect(await caller.vehicle.list()).toEqual([created]);
  });

  it("list only returns the caller's own vehicles", async () => {
    const seed: Vehicle[] = [
      { ...luxurySuv, id: "v1", ownerId: OWNER, createdAt: "2026-08-01T00:00:00Z" },
      { ...luxurySuv, id: "v2", ownerId: "someone_else", createdAt: "2026-08-01T00:00:00Z" },
    ];
    expect(await createCaller(ctx(seed)).vehicle.list()).toHaveLength(1);
  });

  it("rejects a duplicate plate (case-insensitive) with CONFLICT", async () => {
    const caller = createCaller(ctx());
    await caller.vehicle.add(luxurySuv);
    await expect(caller.vehicle.add({ ...luxurySuv, plate: "ka01ab1234" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("allows a second vehicle with no plate", async () => {
    const caller = createCaller(ctx());
    await caller.vehicle.add({ ...luxurySuv, plate: undefined });
    await expect(caller.vehicle.add({ ...luxurySuv, plate: undefined })).resolves.toBeDefined();
  });

  it("caps the garage at 5 vehicles with FORBIDDEN", async () => {
    const seed: Vehicle[] = Array.from({ length: 5 }, (_, i) => ({
      ...luxurySuv,
      id: `v${i}`,
      ownerId: OWNER,
      plate: `KA01AB000${i}`,
      createdAt: "2026-08-01T00:00:00Z",
    }));
    await expect(createCaller(ctx(seed)).vehicle.add({ ...luxurySuv, plate: "KA01ZZ9999" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("validates the input against VehicleSchema", async () => {
    const caller = createCaller(ctx());
    await expect(
      caller.vehicle.add({ ...luxurySuv, segment: "TRUCK" as never })
    ).rejects.toThrow();
  });

  it("remove deletes the owner's vehicle", async () => {
    const seed: Vehicle[] = [
      { ...luxurySuv, id: "v1", ownerId: OWNER, createdAt: "2026-08-01T00:00:00Z" },
    ];
    const caller = createCaller(ctx(seed));
    expect(await caller.vehicle.remove({ id: "v1" })).toEqual({ id: "v1" });
    expect(await caller.vehicle.list()).toEqual([]);
  });

  it("remove is NOT_FOUND for another owner's or a missing vehicle", async () => {
    const seed: Vehicle[] = [
      { ...luxurySuv, id: "v1", ownerId: "someone_else", createdAt: "2026-08-01T00:00:00Z" },
    ];
    const caller = createCaller(ctx(seed));
    await expect(caller.vehicle.remove({ id: "v1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.vehicle.remove({ id: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("requires an authenticated principal", async () => {
    await expect(createCaller(ctx([], null)).vehicle.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("returns NOT_IMPLEMENTED when repositories are not configured", async () => {
    const caller = createCaller(
      makeTestContext({ principal: { userId: OWNER, role: "customer", zoneIds: [] } })
    );
    await expect(caller.vehicle.list()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
  });
});
