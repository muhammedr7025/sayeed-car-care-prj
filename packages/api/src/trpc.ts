import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { assertRole, AccessDeniedError } from "@sayyed/auth";
import type { Context } from "./context";

const t = initTRPC.context<Context>().create({ transformer: superjson });

export const router = t.router;
export const middleware = t.middleware;
export const publicProcedure = t.procedure;
export const createCallerFactory = t.createCallerFactory;

/** Requires an authenticated principal; narrows `ctx.principal` to non-null. */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.principal) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { ...ctx, principal: ctx.principal } });
});

/** Requires an authenticated `worker` principal (e.g. `shift.checkIn`) — a
 *  customer or staff of another role gets FORBIDDEN, not just UNAUTHORIZED. */
export const workerProcedure = protectedProcedure.use(({ ctx, next }) => {
  try {
    assertRole(ctx.principal, "worker");
  } catch (err) {
    if (err instanceof AccessDeniedError) {
      throw new TRPCError({ code: "FORBIDDEN", message: err.message });
    }
    throw err;
  }
  return next({ ctx });
});
