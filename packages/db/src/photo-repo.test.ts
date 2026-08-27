import { describe, it, expect, vi } from "vitest";
import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { createPrismaPhotoRepo } from "./photo-repo";

const capturedAt = new Date("2026-08-27T04:05:00.000Z");

const row = {
  id: "photo_1",
  jobId: "job_1",
  kind: "BEFORE",
  angle: "FRONT",
  storageKey: "photos/job_1/front.jpg",
  sha256: "a".repeat(64),
  capturedAt,
  uploadedAt: null,
};

describe("createPrismaPhotoRepo", () => {
  it("creates a photo and maps the row back, omitting uploadedAt when unset", async () => {
    const create = vi.fn(async () => row);
    const prisma = { photoAsset: { create } } as unknown as PrismaClient;

    const result = await createPrismaPhotoRepo(prisma).addPhoto({
      jobId: "job_1",
      kind: "BEFORE",
      angle: "FRONT",
      storageKey: "photos/job_1/front.jpg",
      sha256: "a".repeat(64),
      capturedAt: capturedAt.toISOString(),
    });

    expect(result).toEqual({
      id: "photo_1",
      jobId: "job_1",
      kind: "BEFORE",
      angle: "FRONT",
      storageKey: "photos/job_1/front.jpg",
      sha256: "a".repeat(64),
      capturedAt: capturedAt.toISOString(),
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        jobId: "job_1",
        kind: "BEFORE",
        angle: "FRONT",
        storageKey: "photos/job_1/front.jpg",
        sha256: "a".repeat(64),
        capturedAt,
      },
    });
  });

  it("is idempotent on a P2002 unique-constraint violation — returns the existing row", async () => {
    const conflictError = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002",
      clientVersion: "6.19.3",
    });
    const create = vi.fn(async () => {
      throw conflictError;
    });
    const findUniqueOrThrow = vi.fn(async () => row);
    const prisma = { photoAsset: { create, findUniqueOrThrow } } as unknown as PrismaClient;

    const result = await createPrismaPhotoRepo(prisma).addPhoto({
      jobId: "job_1",
      kind: "BEFORE",
      angle: "FRONT",
      storageKey: "photos/job_1/front.jpg",
      sha256: "a".repeat(64),
      capturedAt: capturedAt.toISOString(),
    });

    expect(result.id).toBe("photo_1");
    expect(findUniqueOrThrow).toHaveBeenCalledWith({
      where: { jobId_sha256: { jobId: "job_1", sha256: "a".repeat(64) } },
    });
  });

  it("re-throws any other error", async () => {
    const create = vi.fn(async () => {
      throw new Error("boom");
    });
    const prisma = { photoAsset: { create } } as unknown as PrismaClient;

    await expect(
      createPrismaPhotoRepo(prisma).addPhoto({
        jobId: "job_1",
        kind: "BEFORE",
        angle: "FRONT",
        storageKey: "k",
        sha256: "a".repeat(64),
        capturedAt: capturedAt.toISOString(),
      })
    ).rejects.toThrow("boom");
  });

  it("capturedAngles returns the distinct angles for a job/kind", async () => {
    const findMany = vi.fn(async () => [{ angle: "FRONT" }, { angle: "REAR" }]);
    const prisma = { photoAsset: { findMany } } as unknown as PrismaClient;

    const angles = await createPrismaPhotoRepo(prisma).capturedAngles("job_1", "BEFORE");

    expect(angles).toEqual(["FRONT", "REAR"]);
    expect(findMany).toHaveBeenCalledWith({
      where: { jobId: "job_1", kind: "BEFORE" },
      select: { angle: true },
      distinct: ["angle"],
    });
  });

  it("listByJob returns every photo of a kind, mapped, in capture order (TRK-2)", async () => {
    const findMany = vi.fn(async () => [row]);
    const prisma = { photoAsset: { findMany } } as unknown as PrismaClient;

    const photos = await createPrismaPhotoRepo(prisma).listByJob("job_1", "BEFORE");

    expect(photos).toEqual([
      {
        id: "photo_1",
        jobId: "job_1",
        kind: "BEFORE",
        angle: "FRONT",
        storageKey: "photos/job_1/front.jpg",
        sha256: "a".repeat(64),
        capturedAt: capturedAt.toISOString(),
      },
    ]);
    expect(findMany).toHaveBeenCalledWith({
      where: { jobId: "job_1", kind: "BEFORE" },
      orderBy: { capturedAt: "asc" },
    });
  });
});
