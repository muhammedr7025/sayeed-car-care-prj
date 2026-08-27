import { describe, it, expect } from "vitest";
import { assertNoRawCustomerPhone } from "@sayyed/types";
import type { JobQueueEntry, PhotoAsset } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryJobRepo, createInMemoryPhotoRepo } from "../repos";

const createCaller = createCallerFactory(appRouter);
const WORKER = "u_worker";
const NOW = Date.parse("2026-08-27T04:00:00Z"); // ~09:30 IST

const entry = (over: Partial<JobQueueEntry> = {}): JobQueueEntry => ({
  jobId: "job_1",
  bookingId: "bk_1",
  workerId: WORKER,
  status: "ASSIGNED",
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  customerDisplayName: "Priya Sharma",
  customerPhone: "+919886124821",
  vehicleSegment: "SUV",
  vehicleMakeModel: "Toyota Fortuner",
  vehiclePlate: "KA01AB1234",
  addressLine: "Prestige Lakeside Habitat, Tower 4",
  addressGeo: { lat: 12.9716, lng: 77.5946 },
  serviceItemId: "svc_premium_wash",
  ...over,
});

function caller(entries: JobQueueEntry[], role: "worker" | "customer" = "worker") {
  return createCaller(
    makeTestContext({
      principal: { userId: WORKER, role, zoneIds: [] },
      repos: makeTestRepos({ job: createInMemoryJobRepo(entries) }),
      now: () => NOW,
    })
  );
}

describe("job.queue", () => {
  it("returns a masked WorkerJobCard for each job — never a raw phone (non-negotiable #5)", async () => {
    const [card] = await caller([entry()]).job.queue({});

    expect(card).toBeTruthy();
    expect(card?.customer.displayName).toBe("Priya S.");
    expect(card?.customer.maskedPhone).toBe("•••• •• 4821");
    expect(card?.customer.callProxyToken).toBeTruthy();
    expect(card?.vehicle.plateMasked).not.toContain("01AB");
    expect(card?.mapDeepLink).toContain("12.9716");
    expect(() => assertNoRawCustomerPhone(card)).not.toThrow();
  });

  it("the contract test actually catches a regression that leaks a raw phone", async () => {
    const [card] = await caller([entry()]).job.queue({});
    const leaked = { ...card, customer: { ...card?.customer, phone: "+919886124821" } };
    expect(() => assertNoRawCustomerPhone(leaked)).toThrow(/phone/i);
  });

  it("only returns jobs assigned to the calling worker", async () => {
    const cards = await caller([entry({ jobId: "job_1" }), entry({ jobId: "job_2", workerId: "u_other" })]).job.queue(
      {}
    );
    expect(cards.map((c) => c.jobId)).toEqual(["job_1"]);
  });

  it("only returns jobs whose slot falls on the requested (or today's) date", async () => {
    const cards = await caller([
      entry({ jobId: "yesterday", slotStartsAt: "2026-08-26T09:00:00+05:30" }),
      entry({ jobId: "today", slotStartsAt: "2026-08-27T09:00:00+05:30" }),
      entry({ jobId: "tomorrow", slotStartsAt: "2026-08-28T09:00:00+05:30" }),
    ]).job.queue({});
    expect(cards.map((c) => c.jobId)).toEqual(["today"]);
  });

  it("sequences by slot start time (MVP proxy for route order)", async () => {
    const cards = await caller([
      entry({ jobId: "later", slotStartsAt: "2026-08-27T14:00:00+05:30" }),
      entry({ jobId: "earlier", slotStartsAt: "2026-08-27T09:00:00+05:30" }),
    ]).job.queue({});
    expect(cards.map((c) => c.jobId)).toEqual(["earlier", "later"]);
  });

  it("is FORBIDDEN for a non-worker principal", async () => {
    await expect(caller([entry()], "customer").job.queue({})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.queue({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

const HUB_GEO = { lat: 12.9716, lng: 77.5946 };
const NEARBY_GEO = { lat: 12.9718, lng: 77.5948 }; // a few metres away
const FAR_GEO = { lat: 13.5, lng: 78.5 };

function jobCaller(opts: {
  entries?: JobQueueEntry[];
  photos?: PhotoAsset[];
  role?: "worker" | "customer";
  userId?: string;
} = {}) {
  const jobRepo = createInMemoryJobRepo(opts.entries ?? [entry({ addressGeo: HUB_GEO })]);
  const photoRepo = createInMemoryPhotoRepo(opts.photos ?? []);
  const api = createCaller(
    makeTestContext({
      principal: { userId: opts.userId ?? WORKER, role: opts.role ?? "worker", zoneIds: [] },
      repos: makeTestRepos({ job: jobRepo, photo: photoRepo }),
      now: () => NOW,
    })
  );
  return { api, jobRepo, photoRepo };
}

describe("job.startNavigation", () => {
  it("moves ASSIGNED -> EN_ROUTE for the assigned worker", async () => {
    const { api, jobRepo } = jobCaller({ entries: [entry({ status: "ASSIGNED" })] });
    const result = await api.job.startNavigation({ jobId: "job_1" });
    expect(result.status).toBe("EN_ROUTE");
    expect((await jobRepo.getById("job_1"))?.status).toBe("EN_ROUTE");
  });

  it("rejects an illegal transition (already EN_ROUTE)", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE" })] });
    await expect(api.job.startNavigation({ jobId: "job_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is NOT_FOUND for an unknown job, FORBIDDEN for someone else's", async () => {
    await expect(jobCaller({ entries: [] }).api.job.startNavigation({ jobId: "job_1" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      jobCaller({ entries: [entry({ workerId: "u_other" })] }).api.job.startNavigation({ jobId: "job_1" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication and a worker principal", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.startNavigation({ jobId: "job_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      jobCaller({ role: "customer" }).api.job.startNavigation({ jobId: "job_1" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("job.arrive", () => {
  it("moves EN_ROUTE -> ARRIVED when within the address geofence (JOB-2)", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE", addressGeo: HUB_GEO })] });
    const result = await api.job.arrive({ jobId: "job_1", geo: NEARBY_GEO });
    expect(result.status).toBe("ARRIVED");
  });

  it("rejects arrival outside the geofence — out-of-order/out-of-range rejected server-side (JOB-2)", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE", addressGeo: HUB_GEO })] });
    await expect(api.job.arrive({ jobId: "job_1", geo: FAR_GEO })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an out-of-order transition (not yet EN_ROUTE) even from inside the geofence", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ASSIGNED", addressGeo: HUB_GEO })] });
    await expect(api.job.arrive({ jobId: "job_1", geo: NEARBY_GEO })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE", workerId: "u_other" })] });
    await expect(api.job.arrive({ jobId: "job_1", geo: NEARBY_GEO })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.arrive({ jobId: "job_1", geo: HUB_GEO })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

describe("job.uploadBeforePhoto", () => {
  const photoInput = {
    jobId: "job_1",
    angle: "FRONT" as const,
    storageKey: "photos/job_1/front.jpg",
    sha256: "a".repeat(64),
    capturedAt: "2026-08-27T04:05:00Z",
  };

  it("persists a before-photo once the worker has arrived", async () => {
    const { api, photoRepo } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    const result = await api.job.uploadBeforePhoto(photoInput);
    expect(result.capturedAngles).toEqual(["FRONT"]);
    expect(photoRepo.photos).toHaveLength(1);
  });

  it("is idempotent on a retried upload — same jobId+sha256 never duplicates", async () => {
    const { api, photoRepo } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    await api.job.uploadBeforePhoto(photoInput);
    await api.job.uploadBeforePhoto(photoInput);
    expect(photoRepo.photos).toHaveLength(1);
  });

  it("rejects a before-photo before the worker has arrived", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE" })] });
    await expect(api.job.uploadBeforePhoto(photoInput)).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED", workerId: "u_other" })] });
    await expect(api.job.uploadBeforePhoto(photoInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("job.startWork — non-negotiable #2 (mandatory before-photos)", () => {
  it("rejects ARRIVED -> IN_PROGRESS until every required angle is persisted", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(api.job.startWork({ jobId: "job_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    try {
      await api.job.startWork({ jobId: "job_1" });
    } catch (err) {
      expect((err as { message: string }).message).toContain("BEFORE_PHOTOS_INCOMPLETE");
    }
  });

  it("rejects even when the client sends a forged 'photosComplete'-style flag — there is no such input field", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(
      api.job.startWork({
        jobId: "job_1",
        // @ts-expect-error — proving a forged flag has no effect; it isn't in the schema
        photosComplete: true,
        beforePhotoAnglesCaptured: ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"],
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("allows the transition once every required angle is persisted", async () => {
    const requiredAngles = ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"] as const;
    const photos: PhotoAsset[] = requiredAngles.map((angle, i) => ({
      id: `photo_${i}`,
      jobId: "job_1",
      kind: "BEFORE",
      angle,
      storageKey: `photos/job_1/${angle}.jpg`,
      sha256: String(i).repeat(64).slice(0, 64),
      capturedAt: "2026-08-27T04:05:00Z",
    }));
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })], photos });

    const result = await api.job.startWork({ jobId: "job_1" });
    expect(result.status).toBe("IN_PROGRESS");
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED", workerId: "u_other" })] });
    await expect(api.job.startWork({ jobId: "job_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.startWork({ jobId: "job_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
