import { verifyVerifiedPhoneToken, assertSelfSignupAllowed, AccessDeniedError } from "@sayyed/auth";
import { prisma, createPrismaUserRepo } from "@sayyed/db";
import type { User, UserRepo, Role } from "@sayyed/types";

export interface ResolveCustomerDeps {
  secret: string;
  nowMs: number;
  /** Overridable for tests — defaults to the real Prisma-backed repo. */
  userRepo?: UserRepo;
}

/**
 * Resolves (or auto-provisions) the `customer` behind a verified-phone token
 * minted by `auth.verifyOtp` (PRD §8.1, §9.1; AUTH-3). This is the *only*
 * self-service account-creation path — staff roles are admin-provisioned
 * (WKR-1, ADM-6), enforced here via `assertSelfSignupAllowed`.
 */
export async function resolveCustomerFromVerifiedToken(token: string, deps: ResolveCustomerDeps): Promise<User> {
  const phone = verifyVerifiedPhoneToken(token, { secret: deps.secret, nowMs: deps.nowMs });
  const userRepo = deps.userRepo ?? createPrismaUserRepo(prisma);

  const existing = await userRepo.findByPhone(phone);
  if (existing) return existing;

  assertSelfSignupAllowed("customer");
  return userRepo.createCustomer({ phone });
}

export interface AuthorizedUser {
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
 * The Credentials provider's `authorize()` logic (AUTH-3), extracted so it's
 * testable without spinning up Auth.js itself. Returns `null` — never
 * throws — for anything that just means "this login attempt failed"
 * (missing/invalid/expired token); throws only for a real misconfiguration
 * (no `AUTH_SECRET`), which Auth.js surfaces as a server error rather than a
 * silent failed sign-in.
 */
export async function authorizeVerifiedPhone(
  credentials: Partial<Record<string, unknown>> | undefined,
  deps: AuthorizeVerifiedPhoneDeps = {}
): Promise<AuthorizedUser | null> {
  const token = typeof credentials?.["verifiedToken"] === "string" ? credentials["verifiedToken"] : null;
  if (!token) return null;

  const secret = deps.secret ?? process.env["AUTH_SECRET"];
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured — cannot verify a sign-in token");
  }

  try {
    const user = await resolveCustomerFromVerifiedToken(token, {
      secret,
      nowMs: deps.nowMs ?? Date.now(),
      ...(deps.userRepo ? { userRepo: deps.userRepo } : {}),
    });
    return { id: user.id, role: user.role, zoneIds: user.zoneIds, phone: user.phone };
  } catch (err) {
    if (err instanceof AccessDeniedError) throw err;
    // Invalid/expired/tampered token, or any other verification failure —
    // a failed login, not a crash.
    return null;
  }
}
