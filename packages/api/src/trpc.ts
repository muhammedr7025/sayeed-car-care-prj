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

/** Requires an authenticated `manager` principal (e.g. `manager.dashboard`).
 *  Zone-scoping (`assertZoneAccess`) is a separate, per-procedure check —
 *  this only confirms the caller is a manager at all. */
export const managerProcedure = protectedProcedure.use(({ ctx, next }) => {
  try {
    assertRole(ctx.principal, "manager");
  } catch (err) {
    if (err instanceof AccessDeniedError) {
      throw new TRPCError({ code: "FORBIDDEN", message: err.message });
    }
    throw err;
  }
  return next({ ctx });
});

/** Requires an `admin` or `super_admin` principal (catalog/pricing/zone
 *  setup, ADM-1/2/4/5). A `super_admin`-only sub-check (role changes,
 *  ADM-6) is done inside the procedures that need it. */
export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.principal.role !== "admin" && ctx.principal.role !== "super_admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: `role "${ctx.principal.role}" is not an admin` });
  }
  return next({ ctx });
});

/** Requires `super_admin` specifically (ADM-6 — creating staff accounts and
 *  changing roles/zones is a step up from ordinary catalog/pricing admin
 *  work, so a plain `admin` gets FORBIDDEN here even though `adminProcedure`
 *  would let them through). */
export const superAdminProcedure = adminProcedure.use(({ ctx, next }) => {
  if (ctx.principal.role !== "super_admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "only a super_admin may manage staff accounts" });
  }
  return next({ ctx });
});
