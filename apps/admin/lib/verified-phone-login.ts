import { verifyVerifiedPhoneToken } from "@sayyed/auth";
import { prisma, createPrismaUserRepo } from "@sayyed/db";
import type { User, UserRepo, Role } from "@sayyed/types";

const ADMIN_ROLES: readonly Role[] = ["admin", "super_admin"];

export class AdminLoginError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_PROVISIONED"
  ) {
    super(message);
    this.name = "AdminLoginError";
  }
}

export interface ResolveAdminDeps {
  secret: string;
  nowMs: number;
  /** Overridable for tests — defaults to the real Prisma-backed repo. */
  userRepo?: UserRepo;
}

/**
 * Resolves the provisioned `admin`/`super_admin` behind a verified-phone
 * token minted by `auth.verifyOtp` (INF-3). Same "no self-signup" boundary
 * as the Worker/Manager Portals' — a phone with no existing admin-tier
 * `User` is rejected, never auto-created. Accepts either admin tier;
 * `super_admin`-only actions (e.g. role changes, ADM-6) are gated further
 * up, inside the procedures that need them, not here.
 */
export async function resolveAdminFromVerifiedToken(token: string, deps: ResolveAdminDeps): Promise<User> {
  const phone = verifyVerifiedPhoneToken(token, { secret: deps.secret, nowMs: deps.nowMs });
  const userRepo = deps.userRepo ?? createPrismaUserRepo(prisma);

  const existing = await userRepo.findByPhone(phone);
  if (!existing || !ADMIN_ROLES.includes(existing.role)) {
    throw new AdminLoginError("no admin account is provisioned for this phone", "NOT_PROVISIONED");
  }
  return existing;
}

export interface AuthorizedAdmin {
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
 * The Credentials provider's `authorize()` logic (INF-3), same shape as
 * every other portal's. Returns `null` — never throws — for anything that
 * just means "this login attempt failed": a missing/invalid/expired token,
 * *or* a phone with no provisioned admin-tier account. Throws only for a
 * real misconfiguration (no `AUTH_SECRET`).
 */
export async function authorizeVerifiedPhone(
  credentials: Partial<Record<string, unknown>> | undefined,
  deps: AuthorizeVerifiedPhoneDeps = {}
): Promise<AuthorizedAdmin | null> {
  const token = typeof credentials?.["verifiedToken"] === "string" ? credentials["verifiedToken"] : null;
  if (!token) return null;

  const secret = deps.secret ?? process.env["AUTH_SECRET"];
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured — cannot verify a sign-in token");
  }

  try {
    const user = await resolveAdminFromVerifiedToken(token, {
      secret,
      nowMs: deps.nowMs ?? Date.now(),
      ...(deps.userRepo ? { userRepo: deps.userRepo } : {}),
    });
    return { id: user.id, role: user.role, zoneIds: user.zoneIds, phone: user.phone };
  } catch {
    return null;
  }
}
