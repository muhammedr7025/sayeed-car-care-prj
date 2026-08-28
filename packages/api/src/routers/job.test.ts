import { describe, it, expect } from "vitest";
import { assertNoRawCustomerPhone } from "@sayyed/types";
import type { JobQueueEntry, PhotoAsset } from "@sayyed/types";
import { createInMemoryOtpStore } from "@sayyed/auth";
import type { OtpServices, Context } from "../context";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import { createInMemoryJobRepo, createInMemoryPhotoRepo, createInMemoryNotificationRepo } from "../repos";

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

/** A ready-to-use in-memory OTP config — `generateCode`/`generateId` are
 *  deterministic so tests can assert on the exact challenge/code. */
function makeOtp(sent: Array<{ phone: string; code: string }> = []): OtpServices {
  let idN = 0;
  return {
    store: createInMemoryOtpStore(),
    now: () => NOW,
    sendCode: (phone, code) => {
      sent.push({ phone, code });
    },
    config: { generateCode: () => "123456", generateId: () => `ch_${(idN += 1)}` },
  };
}

function jobCaller(opts: {
  entries?: JobQueueEntry[];
  photos?: PhotoAsset[];
  role?: "worker" | "customer";
  userId?: string;
  otp?: OtpServices | null;
  notification?: ReturnType<typeof createInMemoryNotificationRepo>;
  realtime?: Context["realtime"];
} = {}) {
  const jobRepo = createInMemoryJobRepo(opts.entries ?? [entry({ addressGeo: HUB_GEO })]);
  const photoRepo = createInMemoryPhotoRepo(opts.photos ?? []);
  const api = createCaller(
    makeTestContext({
      principal: { userId: opts.userId ?? WORKER, role: opts.role ?? "worker", zoneIds: [] },
      repos: makeTestRepos({
        job: jobRepo,
        photo: photoRepo,
        ...(opts.notification ? { notification: opts.notification } : {}),
      }),
      now: () => NOW,
      otp: opts.otp === undefined ? null : opts.otp,
      ...(opts.realtime !== undefined ? { realtime: opts.realtime } : {}),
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

  it("(WA-2) fires WORKER_EN_ROUTE for the job's booking", async () => {
    const notification = createInMemoryNotificationRepo();
    const { api } = jobCaller({ entries: [entry({ status: "ASSIGNED", bookingId: "bk_1" })], notification });
    await api.job.startNavigation({ jobId: "job_1" });
    expect(notification.records).toEqual([
      expect.objectContaining({ dedupeKey: "bk_1:WORKER_EN_ROUTE" }),
    ]);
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

  it("(WA-2) fires WORKER_ARRIVED for the job's booking", async () => {
    const notification = createInMemoryNotificationRepo();
    const { api } = jobCaller({
      entries: [entry({ status: "EN_ROUTE", addressGeo: HUB_GEO, bookingId: "bk_1" })],
      notification,
    });
    await api.job.arrive({ jobId: "job_1", geo: NEARBY_GEO });
    expect(notification.records).toEqual([expect.objectContaining({ dedupeKey: "bk_1:WORKER_ARRIVED" })]);
  });
});

describe("job.updateLocation", () => {
  it("(GPS-2) persists the position while EN_ROUTE and publishes it on the booking's channel", async () => {
    const published: unknown[] = [];
    const realtime = { publish: (channel: string, event: string, payload: unknown) => { published.push({ channel, event, payload }); } };
    const { api, jobRepo } = jobCaller({
      entries: [entry({ status: "EN_ROUTE", bookingId: "bk_1" })],
      realtime,
    });

    const result = await api.job.updateLocation({ jobId: "job_1", geo: { lat: 12.9, lng: 77.6 } });

    expect(result.lastKnownGeo).toEqual({ lat: 12.9, lng: 77.6 });
    expect((await jobRepo.getById("job_1"))?.lastKnownGeo).toEqual({ lat: 12.9, lng: 77.6 });
    expect(published).toEqual([
      { channel: "booking:bk_1", event: "position", payload: expect.objectContaining({ geo: { lat: 12.9, lng: 77.6 } }) },
    ]);
  });

  it("(GPS-2) persists the position while ARRIVED too", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(api.job.updateLocation({ jobId: "job_1", geo: { lat: 12.9, lng: 77.6 } })).resolves.toBeDefined();
  });

  it("is PRECONDITION_FAILED outside EN_ROUTE/ARRIVED", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ASSIGNED" })] });
    await expect(
      api.job.updateLocation({ jobId: "job_1", geo: { lat: 12.9, lng: 77.6 } }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE", workerId: "u_other" })] });
    await expect(
      api.job.updateLocation({ jobId: "job_1", geo: { lat: 12.9, lng: 77.6 } }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not blow up when no realtime channel is wired", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "EN_ROUTE" })], realtime: null });
    await expect(api.job.updateLocation({ jobId: "job_1", geo: { lat: 12.9, lng: 77.6 } })).resolves.toBeDefined();
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.updateLocation({ jobId: "job_1", geo: { lat: 12.9, lng: 77.6 } })).rejects.toMatchObject({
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

describe("job.uploadAfterPhoto", () => {
  const afterPhotoInput = {
    jobId: "job_1",
    angle: "FRONT" as const,
    storageKey: "photos/job_1/after-front.jpg",
    sha256: "b".repeat(64),
    capturedAt: "2026-08-27T05:00:00Z",
  };

  it("persists an after-photo while the job is in progress", async () => {
    const { api, photoRepo } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })] });
    const result = await api.job.uploadAfterPhoto(afterPhotoInput);
    expect(result.capturedAngles).toEqual(["FRONT"]);
    expect(photoRepo.photos).toMatchObject([{ kind: "AFTER" }]);
  });

  it("also allows capture while ADDITIONAL_WORK is open", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ADDITIONAL_WORK" })] });
    await expect(api.job.uploadAfterPhoto(afterPhotoInput)).resolves.toMatchObject({ complete: false });
  });

  it("rejects before the job has started", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(api.job.uploadAfterPhoto(afterPhotoInput)).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is idempotent — a retried upload of the same bytes doesn't duplicate", async () => {
    const { api, photoRepo } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })] });
    await api.job.uploadAfterPhoto(afterPhotoInput);
    await api.job.uploadAfterPhoto(afterPhotoInput);
    expect(photoRepo.photos).toHaveLength(1);
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS", workerId: "u_other" })] });
    await expect(api.job.uploadAfterPhoto(afterPhotoInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("job.requestSignOffOtp", () => {
  it("sends an OTP to the customer's phone — never returning it to the worker", async () => {
    const sent: Array<{ phone: string; code: string }> = [];
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })], otp: makeOtp(sent) });

    const result = await api.job.requestSignOffOtp({ jobId: "job_1" });

    expect(result).toEqual({ challengeId: "ch_1", expiresAtMs: expect.any(Number) });
    expect(result).not.toHaveProperty("phone");
    expect(JSON.stringify(result)).not.toContain("9886124821");
    expect(sent).toEqual([{ phone: "+919886124821", code: "123456" }]);
  });

  it("rejects before the job has started", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })], otp: makeOtp() });
    await expect(api.job.requestSignOffOtp({ jobId: "job_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is NOT_IMPLEMENTED when OTP services aren't configured", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })] });
    await expect(api.job.requestSignOffOtp({ jobId: "job_1" })).rejects.toMatchObject({
      code: "NOT_IMPLEMENTED",
    });
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS", workerId: "u_other" })], otp: makeOtp() });
    await expect(api.job.requestSignOffOtp({ jobId: "job_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("job.signOff", () => {
  it("records a signature sign-off", async () => {
    const { api, jobRepo } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })] });
    const result = await api.job.signOff({
      jobId: "job_1",
      method: "SIGNATURE",
      storageKey: "signatures/job_1.png",
    });
    expect(result.signedOffAt).toBeTruthy();
    expect((await jobRepo.getById("job_1"))?.signedOffAt).toBeTruthy();
  });

  it("records an OTP sign-off only once the code verifies", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })], otp: makeOtp() });
    const { challengeId } = await api.job.requestSignOffOtp({ jobId: "job_1" });

    await expect(
      api.job.signOff({ jobId: "job_1", method: "OTP", challengeId, code: "000000" })
    ).rejects.toThrow();

    const result = await api.job.signOff({ jobId: "job_1", method: "OTP", challengeId, code: "123456" });
    expect(result.signedOffAt).toBeTruthy();
  });

  it("rejects before the job has started", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "ARRIVED" })] });
    await expect(
      api.job.signOff({ jobId: "job_1", method: "SIGNATURE", storageKey: "x" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS", workerId: "u_other" })] });
    await expect(
      api.job.signOff({ jobId: "job_1", method: "SIGNATURE", storageKey: "x" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("job.complete — the handover-side sibling of non-negotiable #2 (JOB-5)", () => {
  const requiredAngles = ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"] as const;
  function afterPhotosFor(jobId: string): PhotoAsset[] {
    return requiredAngles.map((angle, i) => ({
      id: `after_${i}`,
      jobId,
      kind: "AFTER",
      angle,
      storageKey: `photos/${jobId}/after-${angle}.jpg`,
      sha256: String(i).repeat(64).slice(0, 64),
      capturedAt: "2026-08-27T05:05:00Z",
    }));
  }

  it("rejects while after-photos are incomplete, even if signed off", async () => {
    const { api, jobRepo } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })] });
    await jobRepo.recordSignOff("job_1", "SIGNATURE", "2026-08-27T05:10:00Z", "sig.png");
    await expect(api.job.complete({ jobId: "job_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    try {
      await api.job.complete({ jobId: "job_1" });
    } catch (err) {
      expect((err as { message: string }).message).toContain("AFTER_PHOTOS_INCOMPLETE");
    }
  });

  it("rejects when after-photos are complete but sign-off hasn't been recorded", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })], photos: afterPhotosFor("job_1") });
    await expect(api.job.complete({ jobId: "job_1" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: expect.stringContaining("NOT_SIGNED_OFF"),
    });
  });

  it("rejects even when the client sends a forged 'signedOff'-style flag — there is no such input field", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS" })], photos: afterPhotosFor("job_1") });
    await expect(
      api.job.complete({
        jobId: "job_1",
        // @ts-expect-error — proving a forged flag has no effect; it isn't in the schema
        signedOff: true,
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("allows COMPLETED once after-photos are complete and sign-off is recorded", async () => {
    const { api, jobRepo } = jobCaller({
      entries: [entry({ status: "IN_PROGRESS" })],
      photos: afterPhotosFor("job_1"),
    });
    await jobRepo.recordSignOff("job_1", "SIGNATURE", "2026-08-27T05:10:00Z", "sig.png");

    const result = await api.job.complete({ jobId: "job_1" });
    expect(result.status).toBe("COMPLETED");
  });

  it("allows completion from ADDITIONAL_WORK too", async () => {
    const { api, jobRepo } = jobCaller({
      entries: [entry({ status: "ADDITIONAL_WORK" })],
      photos: afterPhotosFor("job_1"),
    });
    await jobRepo.recordSignOff("job_1", "OTP", "2026-08-27T05:10:00Z");
    await expect(api.job.complete({ jobId: "job_1" })).resolves.toMatchObject({ status: "COMPLETED" });
  });

  it("is FORBIDDEN for a job assigned to someone else", async () => {
    const { api } = jobCaller({ entries: [entry({ status: "IN_PROGRESS", workerId: "u_other" })] });
    await expect(api.job.complete({ jobId: "job_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires authentication", async () => {
    const anon = createCaller(makeTestContext({ repos: makeTestRepos() }));
    await expect(anon.job.complete({ jobId: "job_1" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
