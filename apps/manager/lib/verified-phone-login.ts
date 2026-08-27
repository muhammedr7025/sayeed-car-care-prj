import { verifyVerifiedPhoneToken } from "@sayyed/auth";
import { prisma, createPrismaUserRepo } from "@sayyed/db";
import type { User, UserRepo, Role } from "@sayyed/types";

export class ManagerLoginError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_PROVISIONED"
  ) {
    super(message);
    this.name = "ManagerLoginError";
  }
}

export interface ResolveManagerDeps {
  secret: string;
  nowMs: number;
  /** Overridable for tests — defaults to the real Prisma-backed repo. */
  userRepo?: UserRepo;
}

/**
 * Resolves the admin-provisioned `manager` behind a verified-phone token
 * minted by `auth.verifyOtp` (INF-3). Same "no self-signup" boundary as the
 * Worker Portal's `resolveWorkerFromVerifiedToken` — a phone with no
 * existing `manager`-role `User` is rejected, never auto-created.
 */
export async function resolveManagerFromVerifiedToken(token: string, deps: ResolveManagerDeps): Promise<User> {
  const phone = verifyVerifiedPhoneToken(token, { secret: deps.secret, nowMs: deps.nowMs });
  const userRepo = deps.userRepo ?? createPrismaUserRepo(prisma);

  const existing = await userRepo.findByPhone(phone);
  if (!existing || existing.role !== "manager") {
    throw new ManagerLoginError("no manager account is provisioned for this phone", "NOT_PROVISIONED");
  }
  return existing;
}

export interface AuthorizedManager {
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
 * The Credentials provider's `authorize()` logic (INF-3), same shape as the
 * Worker/Customer Portals'. Returns `null` — never throws — for anything
 * that just means "this login attempt failed": a missing/invalid/expired
 * token, *or* a phone with no provisioned manager account. Throws only for
 * a real misconfiguration (no `AUTH_SECRET`).
 */
export async function authorizeVerifiedPhone(
  credentials: Partial<Record<string, unknown>> | undefined,
  deps: AuthorizeVerifiedPhoneDeps = {}
): Promise<AuthorizedManager | null> {
  const token = typeof credentials?.["verifiedToken"] === "string" ? credentials["verifiedToken"] : null;
  if (!token) return null;

  const secret = deps.secret ?? process.env["AUTH_SECRET"];
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured — cannot verify a sign-in token");
  }

  try {
    const user = await resolveManagerFromVerifiedToken(token, {
      secret,
      nowMs: deps.nowMs ?? Date.now(),
      ...(deps.userRepo ? { userRepo: deps.userRepo } : {}),
    });
    return { id: user.id, role: user.role, zoneIds: user.zoneIds, phone: user.phone };
  } catch {
    return null;
  }
}
