import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaZoneRepo } from "./zone-repo";

describe("createPrismaZoneRepo", () => {
  it("maps the geofence JSON column to GeoPoint[]", async () => {
    const geofence = [
      { lat: 12.9, lng: 77.7 },
      { lat: 13.0, lng: 77.7 },
      { lat: 13.0, lng: 77.8 },
    ];
    const prisma = {
      zone: { findMany: vi.fn(async () => [{ id: "z1", active: true, geofence }]) },
    } as unknown as PrismaClient;

    const zones = await createPrismaZoneRepo(prisma).list();
    expect(zones).toEqual([{ id: "z1", active: true, geofence }]);
  });

  it("returns an empty list when there are no zones", async () => {
    const prisma = { zone: { findMany: vi.fn(async () => []) } } as unknown as PrismaClient;
    expect(await createPrismaZoneRepo(prisma).list()).toEqual([]);
  });
});
