import { describe, it, expect } from "vitest";
import type { Booking, PhotoAsset } from "@sayyed/types";
import { appRouter, createCallerFactory } from "../index";
import { makeTestContext, makeTestRepos } from "../testing";
import {
  createInMemoryBookingRepo,
  createInMemoryAddressRepo,
  createInMemoryPhotoRepo,
  createInMemoryJobRepo,
  createInMemoryClaimRepo,
  createInMemoryWalletRepo,
} from "../repos";

const createCaller = createCallerFactory(appRouter);
const CUSTOMER = "u_cust";
const ZONE = "zone_koramangala";
const OTHER_ZONE = "zone_indiranagar";

const draft = (over: Partial<Booking> = {}): Booking => ({
  id: "bk_1",
  customerId: CUSTOMER,
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-09-01T09:00:00+05:30",
  slotEndsAt: "2026-09-01T12:00:00+05:30",
  status: "COMPLETED",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  paymentMode: "PAY_NOW",
  walletAppliedPaise: 0,
  createdAt: "2026-08-20T00:00:00Z",
  ...over,
});

const beforePhoto: PhotoAsset = {
  id: "p1",
  jobId: "job_1",
  kind: "BEFORE",
  angle: "FRONT",
  storageKey: "x",
  sha256: "a".repeat(64),
  capturedAt: "2026-09-01T09:05:00Z",
};
const afterPhoto: PhotoAsset = { ...beforePhoto, id: "p2", kind: "AFTER" };

function setup(opts: {
  booking?: Booking;
  photos?: PhotoAsset[];
  addressZoneId?: string | null;
  claims?: ReturnType<typeof createInMemoryClaimRepo>;
  wallet?: ReturnType<typeof createInMemoryWalletRepo>;
} = {}) {
  const claim = opts.claims ?? createInMemoryClaimRepo([], { bk_1: ZONE });
  const wallet = opts.wallet ?? createInMemoryWalletRepo();
  const repos = makeTestRepos({
    booking: createInMemoryBookingRepo([opts.booking ?? draft()]),
    address: createInMemoryAddressRepo([
      { id: "addr_1", ownerId: CUSTOMER, zoneId: opts.addressZoneId === undefined ? ZONE : opts.addressZoneId },
    ]),
    photo: createInMemoryPhotoRepo(opts.photos ?? [beforePhoto, afterPhoto]),
    job: createInMemoryJobRepo([
      {
        jobId: "job_1",
        bookingId: "bk_1",
        workerId: "u_worker",
        status: "COMPLETED",
        slotStartsAt: "2026-09-01T09:00:00+05:30",
        customerDisplayName: "",
        customerPhone: "",
        vehicleSegment: "SUV",
        vehicleMakeModel: "",
        addressLine: "",
        addressGeo: { lat: 0, lng: 0 },
        serviceItemId: "svc",
      },
    ]),
    claim,
    wallet,
  });
  const customer = createCaller(makeTestContext({ principal: { userId: CUSTOMER, role: "customer", zoneIds: [] }, repos }));
  const manager = createCaller(makeTestContext({ principal: { userId: "u_mgr", role: "manager", zoneIds: [ZONE] }, repos }));
  const admin = createCaller(makeTestContext({ principal: { userId: "u_admin", role: "admin", zoneIds: [] }, repos }));
  return { customer, manager, admin, claim, wallet };
}

describe("claim.raise", () => {
  it("creates an OPEN claim when before/after photos exist and the booking is COMPLETED", async () => {
    const { customer } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "Scratch on the rear bumper" });
    expect(c).toMatchObject({ bookingId: "bk_1", customerId: CUSTOMER, status: "OPEN" });
  });

  it("rejects when the after-photo set is missing", async () => {
    const { customer } = setup({ photos: [beforePhoto] });
    await expect(
      customer.claim.raise({ bookingId: "bk_1", description: "x" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("rejects a booking that isn't COMPLETED", async () => {
    const { customer } = setup({ booking: draft({ status: "IN_SERVICE" }) });
    await expect(
      customer.claim.raise({ bookingId: "bk_1", description: "x" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is NOT_FOUND for another customer's booking", async () => {
    const { customer } = setup({ booking: draft({ customerId: "someone_else" }) });
    await expect(customer.claim.raise({ bookingId: "bk_1", description: "x" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("is CONFLICT when an OPEN claim already exists on the booking", async () => {
    const { customer } = setup();
    await customer.claim.raise({ bookingId: "bk_1", description: "first" });
    await expect(customer.claim.raise({ bookingId: "bk_1", description: "second" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });
});

describe("claim.managerReview", () => {
  it("moves OPEN -> UNDER_REVIEW and records the recommendation", async () => {
    const { customer, manager } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    const reviewed = await manager.claim.managerReview({ claimId: c.id, recommendApprove: true });
    expect(reviewed.status).toBe("UNDER_REVIEW");
    expect(reviewed.managerRecommendsApprove).toBe(true);
    expect(reviewed.managerId).toBe("u_mgr");
  });

  it("is FORBIDDEN for a manager outside the claim's zone", async () => {
    const { customer } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    const outsider = createCaller(
      makeTestContext({
        principal: { userId: "u_mgr2", role: "manager", zoneIds: [OTHER_ZONE] },
        repos: makeTestRepos({
          booking: createInMemoryBookingRepo([draft()]),
          address: createInMemoryAddressRepo([{ id: "addr_1", ownerId: CUSTOMER, zoneId: ZONE }]),
          claim: createInMemoryClaimRepo([c], { bk_1: ZONE }),
        }),
      })
    );
    await expect(outsider.claim.managerReview({ claimId: c.id, recommendApprove: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("is PRECONDITION_FAILED for a claim that isn't OPEN", async () => {
    const { customer, manager } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    await manager.claim.managerReview({ claimId: c.id, recommendApprove: true });
    await expect(manager.claim.managerReview({ claimId: c.id, recommendApprove: true })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });
});

describe("claim.resolve", () => {
  async function toUnderReview() {
    const ctx = setup();
    const c = await ctx.customer.claim.raise({ bookingId: "bk_1", description: "x" });
    await ctx.manager.claim.managerReview({ claimId: c.id, recommendApprove: true });
    return { ...ctx, claimId: c.id };
  }

  it("approves with a compensation amount, admin-only", async () => {
    const { admin, claimId } = await toUnderReview();
    const resolved = await admin.claim.resolve({ claimId, approve: true, compensationPaise: 50_000 });
    expect(resolved.status).toBe("APPROVED");
    expect(resolved.compensationPaise).toBe(50_000);
    expect(resolved.resolvedByAdminId).toBe("u_admin");
  });

  it("requires a compensationPaise when approving", async () => {
    const { admin, claimId } = await toUnderReview();
    await expect(admin.claim.resolve({ claimId, approve: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects without a compensation amount", async () => {
    const { admin, claimId } = await toUnderReview();
    const resolved = await admin.claim.resolve({ claimId, approve: false });
    expect(resolved.status).toBe("REJECTED");
    expect(resolved.compensationPaise).toBeNull();
  });

  it("is FORBIDDEN for a manager token", async () => {
    const { manager, claimId } = await toUnderReview();
    await expect(manager.claim.resolve({ claimId, approve: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is PRECONDITION_FAILED for a claim that isn't UNDER_REVIEW", async () => {
    const { customer, admin } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    await expect(admin.claim.resolve({ claimId: c.id, approve: false })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });
});

describe("claim.compensate", () => {
  async function toApproved() {
    const ctx = setup();
    const c = await ctx.customer.claim.raise({ bookingId: "bk_1", description: "x" });
    await ctx.manager.claim.managerReview({ claimId: c.id, recommendApprove: true });
    const resolved = await ctx.admin.claim.resolve({ claimId: c.id, approve: true, compensationPaise: 50_000 });
    return { ...ctx, claimId: resolved.id };
  }

  it("credits the customer's wallet and moves the claim to COMPENSATED", async () => {
    const { admin, claimId, wallet } = await toApproved();
    const compensated = await admin.claim.compensate({ claimId });
    expect(compensated.status).toBe("COMPENSATED");
    expect(await wallet.balance(CUSTOMER)).toBe(50_000);
  });

  it("is PRECONDITION_FAILED when compensating twice (idempotent, not a double credit)", async () => {
    const { admin, claimId } = await toApproved();
    await admin.claim.compensate({ claimId });
    await expect(admin.claim.compensate({ claimId })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("is PRECONDITION_FAILED for a claim that isn't APPROVED", async () => {
    const { customer, admin } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    await expect(admin.claim.compensate({ claimId: c.id })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
});

describe("claim.mine / claim.forBooking / claim.managerQueue / claim.adminQueue", () => {
  it("claim.mine returns only the caller's own claims", async () => {
    const { customer } = setup();
    await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    expect(await customer.claim.mine()).toHaveLength(1);
  });

  it("claim.forBooking returns null until a claim exists, then the active claim", async () => {
    const { customer } = setup();
    expect(await customer.claim.forBooking({ bookingId: "bk_1" })).toBeNull();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    expect(await customer.claim.forBooking({ bookingId: "bk_1" })).toMatchObject({ id: c.id, status: "OPEN" });
  });

  it("claim.forBooking is NOT_FOUND for another customer's booking", async () => {
    const { customer } = setup({ booking: draft({ customerId: "someone_else" }) });
    await expect(customer.claim.forBooking({ bookingId: "bk_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("claim.managerQueue is zone-scoped", async () => {
    const { customer, manager } = setup();
    await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    expect(await manager.claim.managerQueue({ zoneId: ZONE })).toHaveLength(1);
    await expect(manager.claim.managerQueue({ zoneId: OTHER_ZONE })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("claim.adminQueue lists UNDER_REVIEW claims by default", async () => {
    const { customer, manager, admin } = setup();
    const c = await customer.claim.raise({ bookingId: "bk_1", description: "x" });
    expect(await admin.claim.adminQueue()).toHaveLength(0);
    await manager.claim.managerReview({ claimId: c.id, recommendApprove: true });
    expect(await admin.claim.adminQueue()).toHaveLength(1);
  });
});
