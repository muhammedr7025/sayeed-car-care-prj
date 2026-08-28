import type { User } from "../entities/identity";

/**
 * Persistence port for `User` accounts (PRD §8.1, §9.1; AUTH-3).
 *
 * `createCustomer` is the *only* self-service creation path — Auth.js's
 * Credentials provider auto-provisions a `customer` account the first time a
 * phone number completes OTP verification. Staff roles (worker/manager/admin)
 * are never created here; they're admin-provisioned (WKR-1, ADM-6).
 */
export interface UserRepo {
  findByPhone(phone: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  createCustomer(input: { phone: string; fullName?: string }): Promise<User>;
  /** PROF-1 — self-service edit of the caller's own name / email. Passing
   *  `email: null` clears it; omitting a field leaves it untouched. */
  updateProfile(
    id: string,
    patch: { fullName?: string; email?: string | null },
  ): Promise<User>;
}
