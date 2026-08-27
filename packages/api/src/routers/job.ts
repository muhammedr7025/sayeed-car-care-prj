import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertTransitionAllowed, JobTransitionError, type JobGuardContext } from "@sayyed/booking-engine";
import { formatUtcOffset } from "@sayyed/slot-availability";
import { isWithin } from "@sayyed/geo";
import {
  JobStatusSchema,
  BeforePhotoAngleSchema,
  GeoPointSchema,
  Sha256HexSchema,
  IsoDateTimeSchema,
  REQUIRED_BEFORE_PHOTO_ANGLES,
  type WorkerJobCard,
  type JobDetail,
  type JobStatus,
} from "@sayyed/types";
import { router, publicProcedure, workerProcedure } from "../trpc";
import { assertRepos, type Repos } from "../repos";
import { DEFAULT_SCHEDULING } from "../scheduling-config";

const jobGuardContextSchema = z.object({
  beforePhotoAnglesCaptured: z.array(BeforePhotoAngleSchema),
  requiredBeforePhotoAngles: z.array(BeforePhotoAngleSchema),
});

/** A worker must be within this many metres of the customer's address to
 *  mark ARRIVED (JOB-2) — same radius as the hub check-in geofence (WKR-1). */
const ARRIVAL_RADIUS_METERS = 200;

const NO_PHOTO_GUARD: JobGuardContext = { beforePhotoAnglesCaptured: [], requiredBeforePhotoAngles: [] };

/** Loads a job and asserts the caller owns it — shared by every job-execution
 *  procedure below. NOT_FOUND for an unknown job, FORBIDDEN for someone
 *  else's (never leaking which is which to an unauthorized caller). */
async function assertOwnedJob(repos: Repos, jobId: string, workerId: string): Promise<JobDetail> {
  const job = await repos.job.getById(jobId);
  if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
  if (job.workerId !== workerId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });
  }
  return job;
}

/** Runs the shared state-machine guard, mapping a `JobTransitionError` to the
 *  right tRPC code. */
function assertJobTransition(from: JobStatus, to: JobStatus, guard: JobGuardContext = NO_PHOTO_GUARD): void {
  try {
    assertTransitionAllowed(from, to, guard);
  } catch (err) {
    if (err instanceof JobTransitionError) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${err.code}: ${err.message}`, cause: err });
    }
    throw err;
  }
}

/** "Priya Sharma" → "Priya S." — partial name per privacy policy (PRD §9.2). */
function maskDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? fullName;
  const first = parts[0] as string;
  const lastInitial = parts[parts.length - 1]?.[0];
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

/** "+919886124821" → "•••• •• 4821" — display only, never the number itself. */
function maskPhone(phone: string): string {
  return `•••• •• ${phone.replace(/\D/g, "").slice(-4)}`;
}

/** "KA01AB1234" → "KA •• •• 1234". */
function maskPlate(plate: string | undefined): string {
  if (!plate) return "—";
  const clean = plate.replace(/\s/g, "").toUpperCase();
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 2)} •• •• ${clean.slice(-4)}`;
}

/** UTC ms → the local calendar date (fixed offset, no DST in India) as YYYY-MM-DD. */
function localDate(nowMs: number, offsetMinutes: number): string {
  return new Date(nowMs + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export const jobRouter = router({
  /**
   * Today's job queue for the signed-in worker (PRD §9.1, §9.2; JOB-1).
   * Sequenced by slot start time — an MVP proxy for "route order" (real route
   * optimization is Phase 2). Every customer field is masked into a
   * `WorkerJobCard` here, at the source — raw customer data never leaves
   * `ctx.repos.job` (non-negotiable #5); `assertNoRawCustomerPhone` in
   * `@sayyed/types` is the contract test.
   */
  queue: workerProcedure
    .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }))
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      const offset = formatUtcOffset(DEFAULT_SCHEDULING.utcOffsetMinutes);
      const date = input.date ?? localDate(ctx.now(), DEFAULT_SCHEDULING.utcOffsetMinutes);
      const rangeStartIso = `${date}T00:00:00${offset}`;
      const rangeEndIso = new Date(Date.parse(rangeStartIso) + 24 * 60 * 60 * 1000).toISOString();

      const entries = await ctx.repos.job.listQueueForWorker(ctx.principal.userId, rangeStartIso, rangeEndIso);

      const cards: WorkerJobCard[] = entries.map((entry) => ({
        jobId: entry.jobId,
        status: entry.status,
        ...(entry.startedAt ? { startedAt: entry.startedAt } : {}),
        customer: {
          displayName: maskDisplayName(entry.customerDisplayName),
          maskedPhone: maskPhone(entry.customerPhone),
          callProxyToken: `ct_${entry.jobId}`,
        },
        vehicle: {
          segment: entry.vehicleSegment,
          makeModel: entry.vehicleMakeModel,
          plateMasked: maskPlate(entry.vehiclePlate),
        },
        addressLine: entry.addressLine,
        mapDeepLink: `https://www.google.com/maps/dir/?api=1&destination=${entry.addressGeo.lat},${entry.addressGeo.lng}`,
        // PRD §9.2 special instructions (e.g. "call security gate") — deferred
        // until a source field exists (LOC-3/ADM-4 society particulars).
        specialInstructions: [],
      }));

      return cards;
    }),

  /** "Start Navigation" (PRD §9.2; JOB-2) — ASSIGNED → EN_ROUTE. Worker-only,
   *  owned-job-only; an illegal transition (e.g. already EN_ROUTE) is
   *  PRECONDITION_FAILED, never silently accepted. */
  startNavigation: workerProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      assertJobTransition(job.status, "EN_ROUTE");
      return ctx.repos.job.setStatus(input.jobId, "EN_ROUTE", new Date(ctx.now()).toISOString());
    }),

  /**
   * "Arrived" (PRD §9.2; JOB-2) — EN_ROUTE → ARRIVED, only inside the
   * geofence around the customer's address. Out-of-range is FORBIDDEN, not a
   * UI-only check — a forged/spoofed geo still has to actually land in
   * range, since the address geo it's compared against is looked up
   * server-side from the job's own booking, never client-supplied.
   */
  arrive: workerProcedure
    .input(z.object({ jobId: z.string().min(1), geo: GeoPointSchema }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      assertJobTransition(job.status, "ARRIVED");
      if (!isWithin(input.geo, job.addressGeo, ARRIVAL_RADIUS_METERS)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `OUT_OF_RANGE: you must be within ${ARRIVAL_RADIUS_METERS}m of the address to mark arrival`,
        });
      }
      return ctx.repos.job.setStatus(input.jobId, "ARRIVED", new Date(ctx.now()).toISOString());
    }),

  /**
   * Persists one before-photo (PRD §9.2, §9.4; JOB-3). Only allowed once
   * ARRIVED. Idempotent on `(jobId, sha256)` — a retried upload of the same
   * bytes never creates a duplicate `PhotoAsset` (the repo/DB-level
   * guarantee). The storage key is a placeholder pending the real signed
   * upload (`INF-7`), same pattern as `Vehicle.photoStorageKeys`.
   */
  uploadBeforePhoto: workerProcedure
    .input(
      z.object({
        jobId: z.string().min(1),
        angle: BeforePhotoAngleSchema,
        storageKey: z.string().min(1),
        sha256: Sha256HexSchema,
        capturedAt: IsoDateTimeSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      if (job.status !== "ARRIVED") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "NOT_ARRIVED: before-photos can only be captured after arrival",
        });
      }
      const photo = await ctx.repos.photo.addPhoto({
        jobId: input.jobId,
        kind: "BEFORE",
        angle: input.angle,
        storageKey: input.storageKey,
        sha256: input.sha256,
        capturedAt: input.capturedAt,
      });
      const capturedAngles = await ctx.repos.photo.capturedAngles(input.jobId, "BEFORE");
      return {
        photo,
        capturedAngles,
        requiredAngles: REQUIRED_BEFORE_PHOTO_ANGLES,
        complete: REQUIRED_BEFORE_PHOTO_ANGLES.every((a) => capturedAngles.includes(a)),
      };
    }),

  /**
   * "Start job" (PRD §9.2; JOB-3) — ARRIVED → IN_PROGRESS. THE non-negotiable
   * #2 enforcement point: `beforePhotoAnglesCaptured` is computed here from
   * `ctx.repos.photo` — persisted server state — and nothing else. There is
   * no "photosComplete" (or similarly named) field anywhere in this
   * procedure's input schema, so a client cannot forge completion; it can
   * only actually upload the photos.
   */
  startWork: workerProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const job = await assertOwnedJob(ctx.repos, input.jobId, ctx.principal.userId);
      const beforePhotoAnglesCaptured = await ctx.repos.photo.capturedAngles(input.jobId, "BEFORE");
      assertJobTransition(job.status, "IN_PROGRESS", {
        beforePhotoAnglesCaptured,
        requiredBeforePhotoAngles: REQUIRED_BEFORE_PHOTO_ANGLES,
      });
      return ctx.repos.job.setStatus(input.jobId, "IN_PROGRESS", new Date(ctx.now()).toISOString());
    }),

  /**
   * Server-side job transition. The ARRIVED → IN_PROGRESS before-photo gate
   * (non-negotiable #2) is enforced by `@sayyed/booking-engine`; a failed guard
   * surfaces as PRECONDITION_FAILED with the engine's error code.
   */
  transition: publicProcedure
    .input(
      z.object({
        jobId: z.string(),
        from: JobStatusSchema,
        to: JobStatusSchema,
        guard: jobGuardContextSchema,
      })
    )
    .mutation(({ input }) => {
      try {
        assertTransitionAllowed(input.from, input.to, input.guard);
      } catch (err) {
        if (err instanceof JobTransitionError) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `${err.code}: ${err.message}`,
            cause: err,
          });
        }
        throw err;
      }
      return { jobId: input.jobId, status: input.to };
    }),

  /**
   * Dial the customer through the masking proxy. Accepts a proxy token only —
   * no phone number is ever accepted or returned here (non-negotiable #5).
   */
  callCustomer: publicProcedure
    .input(z.object({ callProxyToken: z.string().min(1) }))
    .mutation(() => ({ status: "ringing" as const, via: "proxy" as const })),
});
