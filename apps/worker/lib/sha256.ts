"use client";

/**
 * SHA-256 hashing (JOB-3) — a real digest computed via the Web Crypto API
 * (available in every evergreen mobile browser), not a stub. The photo
 * *storage* is still a placeholder pending `INF-7`, but the idempotency key
 * (`(jobId, sha256)`) is genuine from day one.
 */
export interface Hasher {
  sha256Hex(bytes: ArrayBuffer): Promise<string>;
}

export const browserHasher: Hasher = {
  async sha256Hex(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  },
};
