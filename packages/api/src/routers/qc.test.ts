import { describe, it, expect } from "vitest";
import type { Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryQcRepo,
  createInMemoryJobRepo,
  createInMemoryBookingRepo,
  createInMemoryAddressRepo,
  type QcJobSeed,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const ZONE = "zone_koramangala";
const OTHER = "zone_indiranagar";
const MANAGER = "u_manager";
const NOW = Date.parse("2026-08-27T10:00:00Z");

const jobSeed = (over: Partial<QcJobSeed> = {}): QcJobSeed => ({
  jobId: "job_1",
  bookingId: "bk_1",
  zoneId: ZONE,
  workerId: "u_worker",
  status: "COMPLETED",
  flagged: true,
  flagReason: "MANUAL",
  reviewedAt: null,
  beforePhotoUrls: ["u/before-front.jpg"],
  afterPhotoUrls: ["u/after-front.jpg"],
  checklistComplete: true,
  ...over,
});

const booking: Booking = {
  id: "bk_1",
  customerId: "u_cust",
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-08-27T09:00:00+05:30",
  slotEndsAt: "2026-08-27T12:00:00+05:30",
  status: "COMPLETED",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
};

function caller(opts: { qcJobs?: QcJobSeed[]; managerZones?: string[]; addressZoneId?: string | null } = {}) {
  const qc = createInMemoryQcRepo(opts.qcJobs ?? [jobSeed()]);
  const jobRepo = createInMemoryJobRepo([
    {
      jobId: "job_1",
      bookingId: "bk_1",
      workerId: "u_worker",
      status: "COMPLETED",
      slotStartsAt: "2026-08-27T09:00:00+05:30",
      customerDisplayName: "",
      customerPhone: "",
      vehicleSegment: "SUV",
      vehicleMakeModel: "",
      addressLine: "",
      addressGeo: { lat: 0, lng: 0 },
      serviceItemId: "svc",
    },
  ]);
  const api = createCaller(
    makeTestContext({
      principal: { userId: MANAGER, role: "manager", zoneIds: opts.managerZones ?? [ZONE] },
      now: () => NOW,
      repos: makeTestRepos({
        qc,
        job: jobRepo,
        booking: createInMemoryBookingRepo([booking]),
        address: createInMemoryAddressRepo([
          { id: "addr_1", ownerId: "u_cust", zoneId: opts.addressZoneId === undefined ? ZONE : opts.addressZoneId },
        ]),
      }),
    })
  );
  return { api, qc };
}

describe("qc.queue", () => {
  it("returns flagged, not-yet-reviewed jobs for the manager's zone", async () => {
    const { api } = caller({
      qcJobs: [
        jobSeed({ jobId: "a" }),
        jobSeed({ jobId: "b", reviewedAt: "2026-08-26T00:00:00Z" }),
        jobSeed({ jobId: "c", flagged: false }),
        jobSeed({ jobId: "d", zoneId: OTHER }),
      ],
    });
    const out = await api.qc.queue({ zoneId: ZONE });
    expect(out.map((c) => c.jobId)).toEqual(["a"]);
    expect(out[0]!.beforePhotoUrls).toEqual(["u/before-front.jpg"]);
    expect(out[0]!.checklistComplete).toBe(true);
  });

  it("is FORBIDDEN for a zone outside the manager's zoneIds", async () => {
    await expect(caller({ managerZones: [OTHER] }).api.qc.queue({ zoneId: ZONE })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("qc.flag / markReviewed", () => {
  it("flags a job and then removes it from the queue once reviewed", async () => {
    const { api } = caller({ qcJobs: [jobSeed({ jobId: "job_1", flagged: false })] });
    await api.qc.flag({ jobId: "job_1", reason: "COMPLAINT" });
    expect((await api.qc.queue({ zoneId: ZONE })).map((c) => c.flagReason)).toEqual(["COMPLAINT"]);

    await api.qc.markReviewed({ jobId: "job_1" });
    expect(await api.qc.queue({ zoneId: ZONE })).toEqual([]);
  });

  it("flag is FORBIDDEN when the job's zone is outside the manager's zones", async () => {
    await expect(
      caller({ managerZones: [OTHER] }).api.qc.flag({ jobId: "job_1", reason: "MANUAL" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("qc.addNote / workerNotes", () => {
  it("records a coaching note against the job's worker, by this manager", async () => {
    const { api } = caller();
    const note = await api.qc.addNote({ jobId: "job_1", note: "Missed the interior-rear angle." });
    expect(note).toMatchObject({ workerId: "u_worker", jobId: "job_1", managerId: MANAGER });

    const notes = await api.qc.workerNotes({ workerId: "u_worker" });
    expect(notes.map((n) => n.note)).toEqual(["Missed the interior-rear angle."]);
  });
});
