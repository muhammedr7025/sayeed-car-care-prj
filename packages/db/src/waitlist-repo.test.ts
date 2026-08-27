import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaWaitlistRepo } from "./waitlist-repo";

describe("createPrismaWaitlistRepo", () => {
  it("writes the lead to WaitlistLead", async () => {
    const create = vi.fn().mockResolvedValue({});
    const prisma = { waitlistLead: { create } } as unknown as PrismaClient;

    await createPrismaWaitlistRepo(prisma).addLead({
      customerId: "u1",
      pincode: "560087",
      lat: 12.95,
      lng: 77.75,
    });

    expect(create).toHaveBeenCalledWith({
      data: { customerId: "u1", pincode: "560087", lat: 12.95, lng: 77.75 },
    });
  });
});
