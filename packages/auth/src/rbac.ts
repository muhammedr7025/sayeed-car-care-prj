import type { Role } from "@sayyed/types";

/**
 * RBAC utilities (PRD §7.2, §11.6; build prompt Phase 0 step 2).
 *
 * - 5 roles: customer | worker | manager | admin | super_admin
 * - Staff accounts are admin-provisioned — no public signup for worker/manager/admin
 *   (PRD §9.1).
 * - Manager sessions carry `zoneIds`; cross-zone access is rejected.
 */

/** Roles that can never self-register; created only by an admin. */
export const ADMIN_PROVISIONED_ROLES = ["worker", "manager", "admin", "super_admin"] as const;
/** Roles allowed to self-register through a public route. */
export const SELF_SIGNUP_ROLES = ["customer"] as const;
/** Roles that are not restricted to particular zones. */
export const ZONE_UNSCOPED_ROLES = ["admin", "super_admin"] as const;

export interface Principal {
  userId: string;
  role: Role;
  /** Zone ids a manager is scoped to. Empty for every other role. */
  zoneIds: readonly string[];
}

export type AccessDeniedCode = "ZONE_FORBIDDEN" | "SELF_SIGNUP_FORBIDDEN" | "ROLE_FORBIDDEN";

export class AccessDeniedError extends Error {
  constructor(
    message: string,
    readonly code: AccessDeniedCode,
    readonly principalRole: Role
  ) {
    super(message);
    this.name = "AccessDeniedError";
  }
}

export function canSelfSignup(role: Role): boolean {
  return (SELF_SIGNUP_ROLES as readonly Role[]).includes(role);
}

export function canAccessZone(principal: Principal, zoneId: string): boolean {
  if ((ZONE_UNSCOPED_ROLES as readonly Role[]).includes(principal.role)) return true;
  if (principal.role === "manager") return principal.zoneIds.includes(zoneId);
  return false;
}

export function assertSelfSignupAllowed(role: Role): void {
  if (canSelfSignup(role)) return;
  throw new AccessDeniedError(
    `role "${role}" cannot self-register — staff accounts are admin-provisioned`,
    "SELF_SIGNUP_FORBIDDEN",
    role
  );
}

/** Guards a procedure that only one role may call (e.g. `shift.checkIn` is
 *  worker-only). Zone-scoping (`assertZoneAccess`) and this are separate
 *  concerns — a manager procedure needs both. */
export function assertRole(principal: Principal, role: Role): void {
  if (principal.role === role) return;
  throw new AccessDeniedError(
    `role "${principal.role}" may not act as ${role}`,
    "ROLE_FORBIDDEN",
    principal.role
  );
}

export function assertZoneAccess(principal: Principal, zoneId: string): void {
  if (canAccessZone(principal, zoneId)) return;
  throw new AccessDeniedError(
    `${principal.role} ${principal.userId} may not act on zone ${zoneId}`,
    "ZONE_FORBIDDEN",
    principal.role
  );
}
