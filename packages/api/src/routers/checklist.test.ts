import { describe, it, expect } from "vitest";
import type { ChecklistTemplate, ChecklistCompletion, JobQueueEntry } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryJobRepo, createInMemoryChecklistRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const WORKER = "u_worker";
const NOW = Date.parse("2026-08-27T10:32:40Z");

const entry = (over: Partial<JobQueueEntry> = {}): JobQueueEntry => ({
  jobId: "job_1",
  bookingId: "bk_1",
  workerId: WORKER,
  status: "IN_PROGRESS",
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  customerDisplayName: "Priya Sharma",
  customerPhone: "+919886124821",
  vehicleSegment: "SUV",
  vehicleMakeModel: "Toyota Fortuner",
  vehiclePlate: "KA01AB1234",
  addressLine: "Prestige Lakeside Habitat, Tower 4",
  addressGeo: { lat: 12.9716, lng: 77.5946 },
  serviceItemId: "svc_premium_wash",
  startedAt: "2026-08-27T10:00:00Z",
  ...over,
});

const template = (over: Partial<ChecklistTemplate> = {}): ChecklistTemplate => ({
  id: "tpl_1",
  serviceItemId: "svc_premium_wash",
  version: 1,
  steps: [
    { key: "exterior_foam_wash", label: "Exterior foam wash", required: true },
    { key: "interior_vacuum", label: "Interior vacuum", required: true },
    { key: "tyre_dressing", label: "Tyre dressing", required: false },
  ],
  ...over,
});

function checklistCaller(opts: {
  entries?: JobQueueEntry[];
  templates?: ChecklistTemplate[];
  completions?: ChecklistCompletion[];
  role?: "worker" | "customer";
  userId?: string;
} = {}) {
  const jobRepo = createInMemoryJobRepo(opts.entries ?? [entry()]);
  const checklistRepo = createInMemoryChecklistRepo(opts.templates ?? [template()], opts.completions ?? []);
  const api = createCaller(
    makeTestContext({
      principal: { userId: opts.userId ?? WORKER, role: opts.role ?? "worker", zoneIds: [] },
      repos: makeTestRepos({ job: jobRepo, checklist: checklistRepo }),
      now: () => NOW,
    })
  );
  return { api, jobRepo, checklistRepo };
}

describe("checklist.getForJob", () => {
  it("returns the service's template and the current (empty) completion state", async () => {
    const { api } = checklistCaller();
    const result = await api.checklist.getForJob({ jobId: "job_1" });
    expect(result.template.steps.map((s) => s.key)).toEqual([
      "exterior_foam_wash",
      "interior_vacuum",
      "tyre_dressing",
    ]);
    expect(result.completedStepKeys).toEqual([]);
    expect(result.complete).toBe(false);
  });

  it("reflects a partially-completed checklist", async () => {
    const { api } = checklistCaller({
      completions: [{ id: "c_1", jobId: "job_1", templateId: "tpl_1", completedStepKeys: ["exterior_foam_wash"] }],
    });
    const result = await api.checklist.getForJob({ jobId: "job_1" });
    expect(result.completedStepKeys).toEqual(["exterior_foam_wash"]);
    expect(result.complete).toBe(false);
  });

  it("is NOT_FOUND when no template is configured for the service", async () => {
    const { api } = checklistCaller({ templates: [] });
    await expect(api.checklist.getForJob({ jobId: "job_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is NOT_FOUND for an unknown job, FORBIDDEN for someone else's", async () => {
    const { api } = checklistCaller();
    await expect(api.checklist.getForJob({ jobId: "missing" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const other = checklistCaller({ entries: [entry({ workerId: "u_other" })] }).api;
    await expect(other.checklist.getForJob({ jobId: "job_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication and a worker role", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.checklist.getForJob({ jobId: "job_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const { api } = checklistCaller({ role: "customer" });
    await expect(api.checklist.getForJob({ jobId: "job_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("checklist.toggleStep", () => {
  it("checks a step on, then off again", async () => {
    const { api } = checklistCaller();
    const on = await api.checklist.toggleStep({ jobId: "job_1", stepKey: "exterior_foam_wash", completed: true });
    expect(on.completedStepKeys).toEqual(["exterior_foam_wash"]);

    const off = await api.checklist.toggleStep({ jobId: "job_1", stepKey: "exterior_foam_wash", completed: false });
    expect(off.completedStepKeys).toEqual([]);
  });

  it("reports 'complete' once every required step is checked, ignoring optional ones", async () => {
    const { api } = checklistCaller();
    await api.checklist.toggleStep({ jobId: "job_1", stepKey: "exterior_foam_wash", completed: true });
    const result = await api.checklist.toggleStep({ jobId: "job_1", stepKey: "interior_vacuum", completed: true });
    expect(result.complete).toBe(true);
  });

  it("rejects an unknown step key", async () => {
    const { api } = checklistCaller();
    await expect(
      api.checklist.toggleStep({ jobId: "job_1", stepKey: "not_a_real_step", completed: true })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects when the job isn't IN_PROGRESS (or ADDITIONAL_WORK)", async () => {
    const { api } = checklistCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(
      api.checklist.toggleStep({ jobId: "job_1", stepKey: "exterior_foam_wash", completed: true })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("allows toggling while ADDITIONAL_WORK is open", async () => {
    const { api } = checklistCaller({ entries: [entry({ status: "ADDITIONAL_WORK" })] });
    const result = await api.checklist.toggleStep({
      jobId: "job_1",
      stepKey: "exterior_foam_wash",
      completed: true,
    });
    expect(result.completedStepKeys).toEqual(["exterior_foam_wash"]);
  });

  it("rejects someone else's job", async () => {
    const { api } = checklistCaller({ entries: [entry({ workerId: "u_other" })] });
    await expect(
      api.checklist.toggleStep({ jobId: "job_1", stepKey: "exterior_foam_wash", completed: true })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("checklist.complete — partial-completion guard + timer (JOB-4)", () => {
  it("rejects while required steps are still missing, even naming which ones", async () => {
    const { api } = checklistCaller({
      completions: [{ id: "c_1", jobId: "job_1", templateId: "tpl_1", completedStepKeys: ["exterior_foam_wash"] }],
    });
    await expect(api.checklist.complete({ jobId: "job_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: expect.stringContaining("interior_vacuum"),
    });
  });

  it("rejects even when the client sends a forged 'complete' flag — there is no such input field", async () => {
    const { api } = checklistCaller();
    await expect(
      api.checklist.complete({
        jobId: "job_1",
        // @ts-expect-error — proving a forged flag has no effect; it isn't in the schema
        complete: true,
        completedStepKeys: ["exterior_foam_wash", "interior_vacuum"],
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("succeeds once every required step is checked, and persists the elapsed timer to Job.durationMinutes", async () => {
    const { api, jobRepo } = checklistCaller({
      completions: [
        {
          id: "c_1",
          jobId: "job_1",
          templateId: "tpl_1",
          completedStepKeys: ["exterior_foam_wash", "interior_vacuum"],
        },
      ],
    });
    const result = await api.checklist.complete({ jobId: "job_1" });
    expect(result.completion.completedAt).toBeTruthy();
    // started 10:00:00Z, "now" is 10:32:40Z -> rounds to 33 minutes.
    expect(result.durationMinutes).toBe(33);

    const job = await jobRepo.getById("job_1");
    expect(job?.durationMinutes).toBe(33);
  });

  it("does not require the optional step", async () => {
    const { api } = checklistCaller({
      completions: [
        {
          id: "c_1",
          jobId: "job_1",
          templateId: "tpl_1",
          completedStepKeys: ["exterior_foam_wash", "interior_vacuum"],
        },
      ],
    });
    await expect(api.checklist.complete({ jobId: "job_1" })).resolves.toMatchObject({ durationMinutes: 33 });
  });

  it("rejects when the job isn't IN_PROGRESS", async () => {
    const { api } = checklistCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(api.checklist.complete({ jobId: "job_1" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});
