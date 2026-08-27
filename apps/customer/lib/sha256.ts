"use client";

/**
 * SHA-256 hashing (VEH-1) — a real digest computed via the Web Crypto API
 * (available in every evergreen browser), not a stub. Vehicle photo
 * *storage* is still a placeholder pending `INF-7`, but the content hash
 * folded into the storage key is genuine from day one — same pattern as
 * the Worker Portal's before/after photo capture (JOB-3/JOB-5).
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
