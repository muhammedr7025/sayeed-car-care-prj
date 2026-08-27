import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertTransitionAllowed, JobTransitionError } from "@sayyed/booking-engine";
import { JobStatusSchema, BeforePhotoAngleSchema } from "@sayyed/types";
import { router, publicProcedure } from "../trpc";

const jobGuardContextSchema = z.object({
  beforePhotoAnglesCaptured: z.array(BeforePhotoAngleSchema),
  requiredBeforePhotoAngles: z.array(BeforePhotoAngleSchema),
});

export const jobRouter = router({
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
