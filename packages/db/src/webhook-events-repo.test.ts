import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaProcessedEventStore } from "./webhook-events-repo";

function mockPrisma() {
  const rows = new Set<string>();
  const prisma = {
    processedWebhookEvent: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        rows.has(where.id) ? { id: where.id, processedAt: new Date() } : null
      ),
      upsert: vi.fn(async ({ where }: { where: { id: string } }) => {
        rows.add(where.id);
        return { id: where.id, processedAt: new Date() };
      }),
    },
  } as unknown as PrismaClient;
  return { prisma, rows };
}

describe("createPrismaProcessedEventStore", () => {
  it("hasProcessed is false until markProcessed is called for that id", async () => {
    const { prisma } = mockPrisma();
    const store = createPrismaProcessedEventStore(prisma);
    expect(await store.hasProcessed("evt_1")).toBe(false);
    await store.markProcessed("evt_1");
    expect(await store.hasProcessed("evt_1")).toBe(true);
  });

  it("tracks event ids independently", async () => {
    const { prisma } = mockPrisma();
    const store = createPrismaProcessedEventStore(prisma);
    await store.markProcessed("evt_1");
    expect(await store.hasProcessed("evt_2")).toBe(false);
  });

  it("marking twice does not error (upsert)", async () => {
    const { prisma } = mockPrisma();
    const store = createPrismaProcessedEventStore(prisma);
    await store.markProcessed("evt_1");
    await expect(store.markProcessed("evt_1")).resolves.toBeUndefined();
  });
});
