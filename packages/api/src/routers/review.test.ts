import { describe, it, expect } from "vitest";
import type { Booking } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryBookingRepo,
  createInMemoryReviewRepo,
  createInMemoryJobRepo,
  createInMemoryQcRepo,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";

const booking = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: CUSTOMER,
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
  ...over,
});

function caller(opts: { booking?: Booking; role?: "customer" | "manager" } = {}) {
  const reviewRepo = createInMemoryReviewRepo();
  const qcRepo = createInMemoryQcRepo([
    {
      jobId: "job_1",
      bookingId: "bk_1",
      zoneId: "z1",
      workerId: "u_worker",
      status: "COMPLETED",
      flagged: false,
      flagReason: "MANUAL",
      reviewedAt: null,
      beforePhotoUrls: [],
      afterPhotoUrls: [],
      checklistComplete: true,
    },
  ]);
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
      principal: { userId: opts.role === "manager" ? "u_mgr" : CUSTOMER, role: opts.role ?? "customer", zoneIds: ["z1"] },
      repos: makeTestRepos({
        booking: createInMemoryBookingRepo([opts.booking ?? booking()]),
        review: reviewRepo,
        job: jobRepo,
        qc: qcRepo,
      }),
    })
  );
  return { api, reviewRepo, qcRepo };
}

describe("review.submit", () => {
  it("records a review with tags and stamps the worker id from the job", async () => {
    const { api } = caller();
    const review = await api.review.submit({ bookingId: "bk_1", rating: 5, tags: ["PUNCTUAL", "GREAT_FINISH"] });
    expect(review).toMatchObject({ rating: 5, workerId: "u_worker", tags: ["PUNCTUAL", "GREAT_FINISH"] });
  });

  it("rejects a second review for the same booking with CONFLICT", async () => {
    const { api } = caller();
    await api.review.submit({ bookingId: "bk_1", rating: 4, tags: [] });
    await expect(api.review.submit({ bookingId: "bk_1", rating: 1, tags: [] })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("auto-flags the job for QC on a low rating (RATE-1 → MGR-3)", async () => {
    const { api, qcRepo } = caller();
    await api.review.submit({ bookingId: "bk_1", rating: 2, tags: ["MISSED_SPOTS"] });
    expect(qcRepo.jobs[0]!.flagged).toBe(true);
    expect(qcRepo.jobs[0]!.flagReason).toBe("LOW_RATING");
  });

  it("does not flag on a 3+ rating", async () => {
    const { api, qcRepo } = caller();
    await api.review.submit({ bookingId: "bk_1", rating: 3, tags: [] });
    expect(qcRepo.jobs[0]!.flagged).toBe(false);
  });

  it("is PRECONDITION_FAILED for a booking that isn't COMPLETED", async () => {
    const { api } = caller({ booking: booking({ status: "IN_SERVICE" }) });
    await expect(api.review.submit({ bookingId: "bk_1", rating: 5, tags: [] })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("is NOT_FOUND for another customer's booking", async () => {
    const { api } = caller({ booking: booking({ customerId: "someone_else" }) });
    await expect(api.review.submit({ bookingId: "bk_1", rating: 5, tags: [] })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("review.workerSummary", () => {
  it("rolls ratings + tag counts up for a worker (manager-only)", async () => {
    const { api, reviewRepo } = caller({ role: "manager" });
    await reviewRepo.create({ bookingId: "b1", workerId: "u_worker", customerId: "c1", rating: 5, tags: ["PUNCTUAL"] });
    await reviewRepo.create({ bookingId: "b2", workerId: "u_worker", customerId: "c2", rating: 3, tags: ["PUNCTUAL", "LATE"] });

    const summary = await api.review.workerSummary({ workerId: "u_worker" });
    expect(summary.reviewCount).toBe(2);
    expect(summary.averageRating).toBe(4);
    expect(summary.tagCounts).toEqual({ PUNCTUAL: 2, LATE: 1 });
  });

  it("is FORBIDDEN for a customer token", async () => {
    const { api } = caller();
    await expect(api.review.workerSummary({ workerId: "u_worker" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
