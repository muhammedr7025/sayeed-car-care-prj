import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaShiftRepo } from "./shift-repo";

describe("createPrismaShiftRepo", () => {
  it("creates a check-in row, flattening geo into lat/lng and mapping the row back", async () => {
    const checkedInAt = new Date("2026-08-27T05:30:00.000Z");
    const createdAt = new Date("2026-08-27T05:30:00.000Z");
    let createData: Record<string, unknown> = {};
    const prisma = {
      shift: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createData = data;
          return {
            id: "shift_1",
            workerId: data["workerId"],
            hubId: data["hubId"],
            lat: data["lat"],
            lng: data["lng"],
            selfieStorageKey: data["selfieStorageKey"],
            checkedInAt,
            createdAt,
          };
        }),
      },
    } as unknown as PrismaClient;

    const result = await createPrismaShiftRepo(prisma).checkIn({
      workerId: "u_worker",
      hubId: "hub_1",
      geo: { lat: 12.9716, lng: 77.5946 },
      selfieStorageKey: "selfies/s1.jpg",
    });

    expect(createData).toMatchObject({
      workerId: "u_worker",
      hubId: "hub_1",
      lat: 12.9716,
      lng: 77.5946,
      selfieStorageKey: "selfies/s1.jpg",
    });
    expect(result).toEqual({
      id: "shift_1",
      workerId: "u_worker",
      hubId: "hub_1",
      geo: { lat: 12.9716, lng: 77.5946 },
      selfieStorageKey: "selfies/s1.jpg",
      checkedInAt: checkedInAt.toISOString(),
      createdAt: createdAt.toISOString(),
    });
  });
});
