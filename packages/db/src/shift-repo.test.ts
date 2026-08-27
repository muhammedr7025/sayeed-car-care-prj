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

  it("findOpenShift queries checkedOutAt: null, ordered by most recent check-in", async () => {
    const row = {
      id: "shift_1",
      workerId: "u_worker",
      hubId: "hub_1",
      lat: 12.9716,
      lng: 77.5946,
      selfieStorageKey: "selfies/s1.jpg",
      checkedInAt: new Date("2026-08-27T05:30:00.000Z"),
      checkedOutAt: null,
      createdAt: new Date("2026-08-27T05:30:00.000Z"),
    };
    const findFirst = vi.fn(async () => row);
    const prisma = { shift: { findFirst } } as unknown as PrismaClient;

    const open = await createPrismaShiftRepo(prisma).findOpenShift("u_worker");

    expect(open?.id).toBe("shift_1");
    expect(open).not.toHaveProperty("checkedOutAt");
    expect(findFirst).toHaveBeenCalledWith({
      where: { workerId: "u_worker", checkedOutAt: null },
      orderBy: { checkedInAt: "desc" },
    });
  });

  it("findOpenShift returns null when there is no open shift", async () => {
    const prisma = { shift: { findFirst: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaShiftRepo(prisma).findOpenShift("u_worker")).toBeNull();
  });

  it("checkOut sets checkedOutAt and maps the row back", async () => {
    const checkedOutAt = new Date("2026-08-27T13:30:00.000Z");
    let updateArgs: Record<string, unknown> = {};
    const prisma = {
      shift: {
        update: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
          updateArgs = { where, data };
          return {
            id: "shift_1",
            workerId: "u_worker",
            hubId: "hub_1",
            lat: 12.9716,
            lng: 77.5946,
            selfieStorageKey: "selfies/s1.jpg",
            checkedInAt: new Date("2026-08-27T05:30:00.000Z"),
            checkedOutAt,
            createdAt: new Date("2026-08-27T05:30:00.000Z"),
          };
        }),
      },
    } as unknown as PrismaClient;

    const result = await createPrismaShiftRepo(prisma).checkOut("shift_1", checkedOutAt.toISOString());

    expect(updateArgs).toEqual({ where: { id: "shift_1" }, data: { checkedOutAt } });
    expect(result.checkedOutAt).toBe(checkedOutAt.toISOString());
  });
});
