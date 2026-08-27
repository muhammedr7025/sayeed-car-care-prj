import { fnv1a64 } from "./hash";

/**
 * Phone-OTP core (PRD §8.1, §9.1). Pure and injectable — the caller supplies
 * the clock (`nowMs`), an `OtpStore` (Redis / Prisma in production, in-memory in
 * tests) and, optionally, code/id generators and a hash function.
 *
 * The plain code is returned from `requestOtp` so the caller can hand it to the
 * Notification Engine (WhatsApp / SMS). It must never be sent back to a client.
 */

export type OtpErrorCode =
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "EXPIRED"
  | "INVALID_CODE"
  | "TOO_MANY_ATTEMPTS"
  | "ALREADY_USED";

export class OtpError extends Error {
  constructor(
    message: string,
    readonly code: OtpErrorCode
  ) {
    super(message);
    this.name = "OtpError";
  }
}

export interface OtpChallenge {
  id: string;
  phone: string;
  codeHash: string;
  createdAtMs: number;
  expiresAtMs: number;
  attempts: number;
  consumed: boolean;
}

export interface OtpStore {
  create(challenge: OtpChallenge): Promise<void> | void;
  get(id: string): Promise<OtpChallenge | null> | OtpChallenge | null;
  save(challenge: OtpChallenge): Promise<void> | void;
  /** How many challenges have been created for `phone` at or after `sinceMs`. */
  countSince(phone: string, sinceMs: number): Promise<number> | number;
}

export interface OtpConfig {
  ttlMs?: number;
  maxAttempts?: number;
  maxRequestsPerWindow?: number;
  requestWindowMs?: number;
  codeLength?: number;
  generateCode?: () => string;
  generateId?: () => string;
  /** Non-reversible transform applied before storage. Override in production. */
  hashCode?: (code: string) => string;
}

const DEFAULTS = {
  ttlMs: 5 * 60_000,
  maxAttempts: 5,
  maxRequestsPerWindow: 5,
  requestWindowMs: 15 * 60_000,
  codeLength: 6,
} as const;

function resolveConfig(config: OtpConfig | undefined) {
  const codeLength = config?.codeLength ?? DEFAULTS.codeLength;
  return {
    ttlMs: config?.ttlMs ?? DEFAULTS.ttlMs,
    maxAttempts: config?.maxAttempts ?? DEFAULTS.maxAttempts,
    maxRequestsPerWindow: config?.maxRequestsPerWindow ?? DEFAULTS.maxRequestsPerWindow,
    requestWindowMs: config?.requestWindowMs ?? DEFAULTS.requestWindowMs,
    codeLength,
    generateCode:
      config?.generateCode ??
      (() => String(Math.floor(Math.random() * 10 ** codeLength)).padStart(codeLength, "0")),
    generateId:
      config?.generateId ??
      (() => `otp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`),
    hashCode: config?.hashCode ?? fnv1a64,
  };
}

export interface RequestOtpInput {
  phone: string;
  nowMs: number;
  store: OtpStore;
  config?: OtpConfig;
}

export interface RequestOtpResult {
  challengeId: string;
  /** Plain code — hand to the SMS/WhatsApp layer; never return to a client. */
  code: string;
  expiresAtMs: number;
}

export async function requestOtp(input: RequestOtpInput): Promise<RequestOtpResult> {
  const cfg = resolveConfig(input.config);

  const recent = await input.store.countSince(input.phone, input.nowMs - cfg.requestWindowMs);
  if (recent >= cfg.maxRequestsPerWindow) {
    throw new OtpError("too many OTP requests — try again later", "RATE_LIMITED");
  }

  const code = cfg.generateCode();
  const challenge: OtpChallenge = {
    id: cfg.generateId(),
    phone: input.phone,
    codeHash: cfg.hashCode(code),
    createdAtMs: input.nowMs,
    expiresAtMs: input.nowMs + cfg.ttlMs,
    attempts: 0,
    consumed: false,
  };
  await input.store.create(challenge);

  return { challengeId: challenge.id, code, expiresAtMs: challenge.expiresAtMs };
}

export interface VerifyOtpInput {
  challengeId: string;
  code: string;
  nowMs: number;
  store: OtpStore;
  config?: OtpConfig;
}

export interface VerifyOtpResult {
  phone: string;
}

export async function verifyOtp(input: VerifyOtpInput): Promise<VerifyOtpResult> {
  const cfg = resolveConfig(input.config);
  const challenge = await input.store.get(input.challengeId);

  if (!challenge) throw new OtpError("no such OTP challenge", "NOT_FOUND");
  if (challenge.consumed) throw new OtpError("this OTP has already been used", "ALREADY_USED");
  if (input.nowMs > challenge.expiresAtMs) throw new OtpError("this OTP has expired", "EXPIRED");
  if (challenge.attempts >= cfg.maxAttempts) {
    throw new OtpError("too many incorrect attempts", "TOO_MANY_ATTEMPTS");
  }

  if (cfg.hashCode(input.code) !== challenge.codeHash) {
    challenge.attempts += 1;
    await input.store.save(challenge);
    throw new OtpError("incorrect code", "INVALID_CODE");
  }

  challenge.consumed = true;
  await input.store.save(challenge);
  return { phone: challenge.phone };
}

/** In-memory `OtpStore` for tests and local dev. Production uses Redis / Prisma. */
export function createInMemoryOtpStore(): OtpStore {
  const byId = new Map<string, OtpChallenge>();
  return {
    create(challenge) {
      byId.set(challenge.id, { ...challenge });
    },
    get(id) {
      const found = byId.get(id);
      return found ? { ...found } : null;
    },
    save(challenge) {
      byId.set(challenge.id, { ...challenge });
    },
    countSince(phone, sinceMs) {
      let count = 0;
      for (const challenge of byId.values()) {
        if (challenge.phone === phone && challenge.createdAtMs >= sinceMs) count += 1;
      }
      return count;
    },
  };
}
