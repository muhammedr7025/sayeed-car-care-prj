/**
 * FNV-1a (64-bit) hex digest — dependency-free and browser-safe.
 *
 * NOT cryptographic. It exists so the OTP core never stores a code in plain
 * text out of the box; production must pass `OtpConfig.hashCode` backed by
 * HMAC-SHA256 with a server-side secret.
 */
export function fnv1a64(input: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}
