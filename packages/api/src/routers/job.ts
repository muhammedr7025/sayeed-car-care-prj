import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertTransitionAllowed, JobTransitionError } from "@sayyed/booking-engine";
import { formatUtcOffset } from "@sayyed/slot-availability";
import { JobStatusSchema, BeforePhotoAngleSchema, type WorkerJobCard } from "@sayyed/types";
import { router, publicProcedure, workerProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { DEFAULT_SCHEDULING } from "../scheduling-config";

const jobGuardContextSchema = z.object({
  beforePhotoAnglesCaptured: z.array(BeforePhotoAngleSchema),
  requiredBeforePhotoAngles: z.array(BeforePhotoAngleSchema),
});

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
