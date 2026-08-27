import type { ChecklistRepo, ChecklistTemplate, ChecklistCompletion } from "@sayyed/types";
import type {
  PrismaClient,
  ChecklistTemplate as PrismaChecklistTemplate,
  ChecklistCompletion as PrismaChecklistCompletion,
} from "@prisma/client";

function templateFromRow(row: PrismaChecklistTemplate): ChecklistTemplate {
  return {
    id: row.id,
    serviceItemId: row.serviceItemId,
    version: row.version,
    steps: row.steps as ChecklistTemplate["steps"],
  };
}

function completionFromRow(row: PrismaChecklistCompletion): ChecklistCompletion {
  return {
    id: row.id,
    jobId: row.jobId,
    templateId: row.templateId,
    completedStepKeys: row.completedStepKeys,
    ...(row.completedAt ? { completedAt: row.completedAt.toISOString() } : {}),
  };
}

/** `ChecklistRepo` backed by the `ChecklistTemplate`/`ChecklistCompletion`
 *  tables (JOB-4; PRD §9.2, §11.6). */
export function createPrismaChecklistRepo(prisma: PrismaClient): ChecklistRepo {
  return {
    async getTemplateForServiceItem(serviceItemId) {
      const row = await prisma.checklistTemplate.findFirst({
        where: { serviceItemId },
        orderBy: { version: "desc" },
      });
      return row ? templateFromRow(row) : null;
    },
    async getCompletion(jobId) {
      const row = await prisma.checklistCompletion.findUnique({ where: { jobId } });
      return row ? completionFromRow(row) : null;
    },
    async setStepCompletion(jobId, templateId, stepKey, completed) {
      const existing = await prisma.checklistCompletion.findUnique({ where: { jobId } });
      const completedStepKeys = new Set(existing?.completedStepKeys ?? []);
      if (completed) completedStepKeys.add(stepKey);
      else completedStepKeys.delete(stepKey);

      const row = await prisma.checklistCompletion.upsert({
        where: { jobId },
        create: { jobId, templateId, completedStepKeys: [...completedStepKeys] },
        update: { completedStepKeys: [...completedStepKeys] },
      });
      return completionFromRow(row);
    },
    async markComplete(jobId, atIso) {
      const row = await prisma.checklistCompletion.update({
        where: { jobId },
        data: { completedAt: new Date(atIso) },
      });
      return completionFromRow(row);
    },
  };
}
