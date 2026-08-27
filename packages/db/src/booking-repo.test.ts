import { describe, it, expect, vi } from "vitest";
import type { PrismaClient, Booking as PrismaBooking } from "@prisma/client";
import { createPrismaBookingRepo } from "./booking-repo";

const row = (over: Partial<PrismaBooking> = {}): PrismaBooking =>
  ({
    id: "bk_1",
    customerId: "u1",
    vehicleId: "v1",
    addressId: "a1",
    serviceItemId: "svc",
    addOnIds: ["ao_1"],
    slotStartsAt: new Date("2026-09-01T03:30:00.000Z"),
    slotEndsAt: new Date("2026-09-01T06:30:00.000Z"),
    status: "DRAFT",
    priceTraceId: "pt_x",
    totalPaise: 420_000,
    promoCode: null,
    paymentId: null,
    paymentMode: "PAY_NOW",
    createdAt: new Date("2026-08-20T00:00:00.000Z"),
    ...over,
  }) as PrismaBooking;

function mockPrisma() {
  const store = new Map<string, PrismaBooking>();
  const createData: Array<Record<string, unknown>> = [];
  const prisma = {
    booking: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        createData.push(data);
        const created = row({ id: "bk_new", ...(data as Partial<PrismaBooking>) });
        store.set(created.id, created);
        return created;
      }),
      findFirst: vi.fn(async ({ where }: { where: { id: string; customerId: string } }) => {
        const found = store.get(where.id);
        return found && found.customerId === where.customerId ? found : null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => store.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<PrismaBooking> }) => {
        const next = row({ ...store.get(where.id), ...data, id: where.id });
        store.set(where.id, next);
        return next;
      }),
    },
  } as unknown as PrismaClient;
  return { prisma, store, createData };
}

describe("createPrismaBookingRepo", () => {
  it("createDraft writes status DRAFT and maps the row back (Date → ISO)", async () => {
    const { prisma, createData } = mockPrisma();
    const booking = await createPrismaBookingRepo(prisma).createDraft({
      customerId: "u1",
      vehicleId: "v1",
      addressId: "a1",
      serviceItemId: "svc",
      addOnIds: ["ao_1"],
      slotStartsAt: "2026-09-01T09:00:00+05:30",
      slotEndsAt: "2026-09-01T12:00:00+05:30",
      priceTraceId: "pt_x",
      totalPaise: 420_000,
    });
    expect(createData[0]).toMatchObject({ status: "DRAFT", priceTraceId: "pt_x", totalPaise: 420_000 });
    expect(booking.status).toBe("DRAFT");
    expect(booking.slotStartsAt).toBe("2026-09-01T03:30:00.000Z");
    expect(booking.promoCode).toBeUndefined();
  });

  it("omits promoCode from the create data when not given", async () => {
    const { prisma, createData } = mockPrisma();
    await createPrismaBookingRepo(prisma).createDraft({
      customerId: "u1",
      vehicleId: "v1",
      addressId: "a1",
      serviceItemId: "svc",
      addOnIds: [],
      slotStartsAt: "2026-09-01T09:00:00+05:30",
      slotEndsAt: "2026-09-01T12:00:00+05:30",
      priceTraceId: "pt_x",
      totalPaise: 1,
    });
    expect(createData[0]).not.toHaveProperty("promoCode");
  });

  it("getOwned scopes to the customer", async () => {
    const { prisma, store } = mockPrisma();
    store.set("bk_1", row({ id: "bk_1", customerId: "u1" }));
    const repo = createPrismaBookingRepo(prisma);
    expect(await repo.getOwned("bk_1", "u1")).not.toBeNull();
    expect(await repo.getOwned("bk_1", "u2")).toBeNull();
  });

  it("setStatus updates and returns the mapped booking", async () => {
    const { prisma, store } = mockPrisma();
    store.set("bk_1", row({ id: "bk_1" }));
    const updated = await createPrismaBookingRepo(prisma).setStatus("bk_1", "PENDING_PAYMENT");
    expect(updated.status).toBe("PENDING_PAYMENT");
  });

  it("confirmPayAfter sets status CONFIRMED and paymentMode PAY_AFTER together (PAY-3)", async () => {
    const { prisma, store } = mockPrisma();
    store.set("bk_1", row({ id: "bk_1" }));
    const updated = await createPrismaBookingRepo(prisma).confirmPayAfter("bk_1");
    expect(updated.status).toBe("CONFIRMED");
    expect(updated.paymentMode).toBe("PAY_AFTER");
    expect(prisma.booking.update).toHaveBeenCalledWith({
      where: { id: "bk_1" },
      data: { status: "CONFIRMED", paymentMode: "PAY_AFTER" },
    });
  });

  it("getById is unscoped (no customerId) and returns null when missing", async () => {
    const { prisma, store } = mockPrisma();
    store.set("bk_1", row({ id: "bk_1", customerId: "u1" }));
    const repo = createPrismaBookingRepo(prisma);
    expect((await repo.getById("bk_1"))?.customerId).toBe("u1");
    expect(await repo.getById("nope")).toBeNull();
  });
});
