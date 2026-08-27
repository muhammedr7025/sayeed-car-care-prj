import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaHubRepo } from "./hub-repo";

describe("createPrismaHubRepo", () => {
  it("maps lat/lng into a geo point", async () => {
    const prisma = {
      hub: { findUnique: vi.fn(async () => ({ id: "hub_1", lat: 12.9716, lng: 77.5946 })) },
    } as unknown as PrismaClient;

    expect(await createPrismaHubRepo(prisma).getById("hub_1")).toEqual({
      id: "hub_1",
      geo: { lat: 12.9716, lng: 77.5946 },
    });
  });

  it("returns null for an unknown hub", async () => {
    const prisma = { hub: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaHubRepo(prisma).getById("nope")).toBeNull();
  });
});
