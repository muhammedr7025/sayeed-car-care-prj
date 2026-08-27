import type { ChecklistTemplate, ChecklistCompletion } from "../entities/booking";

/**
 * Checklist persistence (JOB-4; PRD §9.2, §11.6). Templates are configured
 * per service item (ADM territory, not built yet); completions are 1:1 with
 * a `Job`.
 */
export interface ChecklistRepo {
  /** The active (highest-version) template for a service item, or `null` if
   *  none has been configured yet. */
  getTemplateForServiceItem(serviceItemId: string): Promise<ChecklistTemplate | null>;
  getCompletion(jobId: string): Promise<ChecklistCompletion | null>;
  /** Upserts the completion row for `jobId` and toggles one step on/off.
   *  Never overwrites `completedAt`. */
  setStepCompletion(
    jobId: string,
    templateId: string,
    stepKey: string,
    completed: boolean
  ): Promise<ChecklistCompletion>;
  /** Marks the completion complete at `atIso` — the caller has already
   *  verified every required step is checked (`missingRequiredSteps`). */
  markComplete(jobId: string, atIso: string): Promise<ChecklistCompletion>;
}
