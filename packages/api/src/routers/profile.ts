import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { UserSchema } from "@sayyed/types";
import { router, protectedProcedure } from "../trpc";
import { assertRepos } from "../repos";

/** PROF-1 — the signed-in customer editing their own name / email. `email` is
 *  `null` to clear, a string to set, absent to leave alone. `.strict()` so a
 *  forged `role` / `phone` / `verified` is rejected outright, not silently
 *  dropped. */
const profileUpdateInput = z
  .object({
    fullName: UserSchema.shape.fullName.optional(),
    email: UserSchema.shape.email.unwrap().nullable().optional(),
  })
  .strict();

export const profileRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    const me = await ctx.repos.user.findById(ctx.principal.userId);
    if (!me) throw new TRPCError({ code: "NOT_FOUND", message: "no profile for this account" });
    return me;
  }),

  update: protectedProcedure.input(profileUpdateInput).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    const userId = ctx.principal.userId;

    if (typeof input.email === "string") {
      const owner = await ctx.repos.user.findByEmail(input.email);
      if (owner && owner.id !== userId) {
        throw new TRPCError({ code: "CONFLICT", message: "that email is already linked to another account" });
      }
    }

    return ctx.repos.user.updateProfile(userId, input);
  }),
});
