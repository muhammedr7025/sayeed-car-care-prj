import { prisma, createPrismaUserRepo } from "@sayyed/db";
import type { UserRepo, Role } from "@sayyed/types";

export interface GoogleProfile {
  email?: string | null;
  email_verified?: boolean;
}

export interface AuthorizedUser {
  id: string;
  role: Role;
  zoneIds: string[];
  phone: string;
}

export interface GoogleAccountLinkDeps {
  /** Overridable for tests — defaults to the real Prisma-backed repo. */
  userRepo?: UserRepo;
}

/**
 * Google sign-in (AUTH-4) is a link, never a signup: it resolves to the same
 * `User` an existing phone-verified customer already has, matched by
 * verified email (set via PROF-1) — it can never create an account, and a
 * staff account (worker/manager/admin) can never sign in this way. Returns
 * `null` for anything that just means "deny this sign-in" (no match, no
 * verified email, not a customer) — never throws for those; the caller
 * denies via `signIn` returning `false`, not an error page.
 */
export async function resolveGoogleAccountLink(
  profile: GoogleProfile | null | undefined,
  deps: GoogleAccountLinkDeps = {},
): Promise<AuthorizedUser | null> {
  if (!profile?.email || profile.email_verified !== true) return null;

  const userRepo = deps.userRepo ?? createPrismaUserRepo(prisma);
  const user = await userRepo.findByEmail(profile.email);
  if (!user || user.role !== "customer") return null;

  return { id: user.id, role: user.role, zoneIds: user.zoneIds, phone: user.phone };
}
