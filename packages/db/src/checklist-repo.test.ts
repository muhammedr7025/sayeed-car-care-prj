import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaChecklistRepo } from "./checklist-repo";

const templateRow = {
  id: "tpl_1",
  serviceItemId: "svc_premium_wash",
  version: 2,
  steps: [
    { key: "exterior_foam_wash", label: "Exterior foam wash", required: true },
    { key: "interior_vacuum", label: "Interior vacuum", required: true },
  ],
};

const completionRow = {
  id: "c_1",
  jobId: "job_1",
  templateId: "tpl_1",
  completedStepKeys: ["exterior_foam_wash"],
  completedAt: null as Date | null,
};

describe("createPrismaChecklistRepo", () => {
  it("getTemplateForServiceItem returns the highest version, mapping the Json steps column", async () => {
    const findFirst = vi.fn(async () => templateRow);
    const prisma = { checklistTemplate: { findFirst } } as unknown as PrismaClient;

    const template = await createPrismaChecklistRepo(prisma).getTemplateForServiceItem("svc_premium_wash");

    expect(template).toEqual({
      id: "tpl_1",
      serviceItemId: "svc_premium_wash",
      version: 2,
      steps: templateRow.steps,
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { serviceItemId: "svc_premium_wash" },
      orderBy: { version: "desc" },
    });
  });

  it("getTemplateForServiceItem returns null when none is configured", async () => {
    const prisma = { checklistTemplate: { findFirst: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaChecklistRepo(prisma).getTemplateForServiceItem("svc_x")).toBeNull();
  });

  it("getCompletion maps a row, omitting completedAt when null", async () => {
    const findUnique = vi.fn(async () => completionRow);
    const prisma = { checklistCompletion: { findUnique } } as unknown as PrismaClient;

    const completion = await createPrismaChecklistRepo(prisma).getCompletion("job_1");

    expect(completion).toEqual({
      id: "c_1",
      jobId: "job_1",
      templateId: "tpl_1",
      completedStepKeys: ["exterior_foam_wash"],
    });
    expect(findUnique).toHaveBeenCalledWith({ where: { jobId: "job_1" } });
  });

  it("getCompletion returns null when no completion exists yet", async () => {
    const prisma = { checklistCompletion: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaChecklistRepo(prisma).getCompletion("job_1")).toBeNull();
  });

  it("setStepCompletion upserts, adding a step to the existing set", async () => {
    const findUnique = vi.fn(async () => completionRow);
    const upsert = vi.fn(async () => ({ ...completionRow, completedStepKeys: ["exterior_foam_wash", "interior_vacuum"] }));
    const prisma = { checklistCompletion: { findUnique, upsert } } as unknown as PrismaClient;

    const completion = await createPrismaChecklistRepo(prisma).setStepCompletion(
      "job_1",
      "tpl_1",
      "interior_vacuum",
      true
    );

    expect(completion.completedStepKeys).toEqual(["exterior_foam_wash", "interior_vacuum"]);
    expect(upsert).toHaveBeenCalledWith({
      where: { jobId: "job_1" },
      create: { jobId: "job_1", templateId: "tpl_1", completedStepKeys: ["exterior_foam_wash", "interior_vacuum"] },
      update: { completedStepKeys: ["exterior_foam_wash", "interior_vacuum"] },
    });
  });

  it("setStepCompletion removes a step when uncompleted", async () => {
    const findUnique = vi.fn(async () => completionRow);
    const upsert = vi.fn(async () => ({ ...completionRow, completedStepKeys: [] }));
    const prisma = { checklistCompletion: { findUnique, upsert } } as unknown as PrismaClient;

    await createPrismaChecklistRepo(prisma).setStepCompletion("job_1", "tpl_1", "exterior_foam_wash", false);

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { jobId: "job_1", templateId: "tpl_1", completedStepKeys: [] },
        update: { completedStepKeys: [] },
      })
    );
  });

  it("setStepCompletion creates a fresh completion when none exists yet", async () => {
    const findUnique = vi.fn(async () => null);
    const upsert = vi.fn(async () => ({ ...completionRow, completedStepKeys: ["exterior_foam_wash"] }));
    const prisma = { checklistCompletion: { findUnique, upsert } } as unknown as PrismaClient;

    await createPrismaChecklistRepo(prisma).setStepCompletion("job_1", "tpl_1", "exterior_foam_wash", true);

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { jobId: "job_1", templateId: "tpl_1", completedStepKeys: ["exterior_foam_wash"] } })
    );
  });

  it("markComplete sets completedAt", async () => {
    const update = vi.fn(async () => ({ ...completionRow, completedAt: new Date("2026-08-27T10:33:00.000Z") }));
    const prisma = { checklistCompletion: { update } } as unknown as PrismaClient;

    const completion = await createPrismaChecklistRepo(prisma).markComplete("job_1", "2026-08-27T10:33:00.000Z");

    expect(completion.completedAt).toBe("2026-08-27T10:33:00.000Z");
    expect(update).toHaveBeenCalledWith({
      where: { jobId: "job_1" },
      data: { completedAt: new Date("2026-08-27T10:33:00.000Z") },
    });
  });
});
