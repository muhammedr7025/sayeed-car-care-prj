/** Unambiguous when read aloud or handwritten — no `0/O`, `1/I/L` confusion
 *  pairs (REF-1). Uppercase only; the redeem procedure should normalize
 *  whatever a customer types before comparing. */
export const REFERRAL_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

/** Generates one referral code. `random` is injectable (defaults to
 *  `Math.random`) so tests can drive it deterministically; the repo layer is
 *  responsible for retrying on a unique-constraint collision. */
export function generateReferralCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    const index = Math.floor(random() * REFERRAL_CODE_ALPHABET.length);
    code += REFERRAL_CODE_ALPHABET[index];
  }
  return code;
}
