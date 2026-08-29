import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { BeforePhotoAngleSchema, Sha256HexSchema } from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

const MediaUploadInput = z.discriminatedUnion("purpose", [
  z.object({
    purpose: z.literal("JOB_PHOTO"),
    jobId: z.string().min(1),
    kind: z.enum(["BEFORE", "AFTER"]),
    angle: BeforePhotoAngleSchema,
    sha256: Sha256HexSchema,
    contentType: z.string().min(1),
  }),
  z.object({
    purpose: z.literal("SIGNATURE"),
    jobId: z.string().min(1),
    sha256: Sha256HexSchema,
    contentType: z.string().min(1),
  }),
  z.object({
    purpose: z.literal("SELFIE"),
    sha256: Sha256HexSchema,
    contentType: z.string().min(1),
  }),
  z.object({
    purpose: z.literal("VEHICLE_PHOTO"),
    vehicleId: z.string().min(1),
    sha256: Sha256HexSchema,
    contentType: z.string().min(1),
  }),
]);

export const mediaRouter = router({
  /**
   * A presigned upload URL for one photo/signature/selfie (INF-7). The
   * storage key is always derived here from the caller's own verified
   * ownership of the target resource — never accepted from the client — so
   * a caller can never write into another worker's job or another
   * customer's vehicle namespace. `NOT_IMPLEMENTED` until `ctx.media` is
   * wired (real `MEDIA_S3_*` credentials), same convention as
   * `payment.createOrder`.
   */
  createUploadUrl: protectedProcedure.input(MediaUploadInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    if (!ctx.media) throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "media storage not configured" });

    let key: string;
    switch (input.purpose) {
      case "JOB_PHOTO":
      case "SIGNATURE": {
        if (ctx.principal.role !== "worker") {
          throw new TRPCError({ code: "FORBIDDEN", message: "worker-only" });
        }
        const job = await ctx.repos.job.getById(input.jobId);
        if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "unknown job" });
        if (job.workerId !== ctx.principal.userId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "not your job" });
        }
        key =
          input.purpose === "JOB_PHOTO"
            ? `photos/${input.jobId}/${input.kind}/${input.angle}-${input.sha256}`
            : `signatures/${input.jobId}-${input.sha256}`;
        break;
      }
      case "SELFIE": {
        if (ctx.principal.role !== "worker") {
          throw new TRPCError({ code: "FORBIDDEN", message: "worker-only" });
        }
        key = `selfies/${ctx.principal.userId}-${input.sha256}`;
        break;
      }
      case "VEHICLE_PHOTO": {
        const vehicle = await ctx.repos.vehicle.getById(input.vehicleId);
        if (!vehicle) throw new TRPCError({ code: "NOT_FOUND", message: "unknown vehicle" });
        if (vehicle.ownerId !== ctx.principal.userId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "not your vehicle" });
        }
        key = `vehicles/${input.vehicleId}/${input.sha256}`;
        break;
      }
    }

    const { uploadUrl } = await ctx.media.createUploadUrl({ key, contentType: input.contentType });
    return { uploadUrl, storageKey: key };
  }),
});
