import { verifyVerifiedPhoneToken } from "@sayyed/auth";
import { prisma, createPrismaUserRepo } from "@sayyed/db";
import type { User, UserRepo, Role } from "@sayyed/types";

export class WorkerLoginError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_PROVISIONED"
  ) {
    super(message);
    this.name = "WorkerLoginError";
  }
}

export interface ResolveWorkerDeps {
  secret: string;
  nowMs: number;
  /** Overridable for tests — defaults to the real Prisma-backed repo. */
  userRepo?: UserRepo;
}

/**
 * Resolves the admin-provisioned `worker` behind a verified-phone token
 * minted by `auth.verifyOtp` (PRD §9.1; WKR-1). Unlike the Customer
 * Portal's `resolveCustomerFromVerifiedToken`, this **never** creates an
 * account — a phone with no existing `worker`-role `User` is rejected.
 * Staff accounts are admin-provisioned only.
 */
export async function resolveWorkerFromVerifiedToken(token: string, deps: ResolveWorkerDeps): Promise<User> {
  const phone = verifyVerifiedPhoneToken(token, { secret: deps.secret, nowMs: deps.nowMs });
  const userRepo = deps.userRepo ?? createPrismaUserRepo(prisma);

  const existing = await userRepo.findByPhone(phone);
  if (!existing || existing.role !== "worker") {
    throw new WorkerLoginError("no worker account is provisioned for this phone", "NOT_PROVISIONED");
  }
  return existing;
}

export interface AuthorizedWorker {
  id: string;
  role: Role;
  zoneIds: string[];
  phone: string;
}

export interface AuthorizeVerifiedPhoneDeps {
  /** Defaults to `process.env.AUTH_SECRET`. */
  secret?: string | undefined;
  nowMs?: number;
  userRepo?: UserRepo;
}

/**
 * The Credentials provider's `authorize()` logic (WKR-1), extracted for
 * testability (same shape as the Customer Portal's, see `apps/customer/lib`).
 * Returns `null` — never throws — for anything that just means "this login
 * attempt failed": a missing/invalid/expired token, *or* a phone with no
 * provisioned worker account (the "no public signup" boundary). Throws only
 * for a real misconfiguration (no `AUTH_SECRET`).
 */
export async function authorizeVerifiedPhone(
  credentials: Partial<Record<string, unknown>> | undefined,
  deps: AuthorizeVerifiedPhoneDeps = {}
): Promise<AuthorizedWorker | null> {
  const token = typeof credentials?.["verifiedToken"] === "string" ? credentials["verifiedToken"] : null;
  if (!token) return null;

  const secret = deps.secret ?? process.env["AUTH_SECRET"];
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured — cannot verify a sign-in token");
  }

  try {
    const user = await resolveWorkerFromVerifiedToken(token, {
      secret,
      nowMs: deps.nowMs ?? Date.now(),
      ...(deps.userRepo ? { userRepo: deps.userRepo } : {}),
    });
    return { id: user.id, role: user.role, zoneIds: user.zoneIds, phone: user.phone };
  } catch {
    return null;
  }
}
