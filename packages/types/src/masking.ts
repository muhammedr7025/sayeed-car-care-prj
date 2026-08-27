/**
 * Data-masking contract (PRD §13, §9.2; non-negotiable #5).
 *
 * Workers must NEVER receive a raw customer phone number in any API response.
 * They get a `maskedPhone` for display and a `callProxyToken` for click-to-call
 * through a masking proxy. `assertNoRawCustomerPhone` is the runtime guard the
 * Worker Portal API client pipes every response through — and the shared
 * contract test other packages use to check their own responses at the source.
 *
 * Lives in `@sayyed/types` (a dependency-free leaf) so both `@sayyed/api-client`
 * (which re-exports it) and `@sayyed/api` (server-side contract tests) can use
 * it without a workspace dependency cycle.
 */

/** Field names that must never appear in a Worker Portal response. */
export const FORBIDDEN_PHONE_KEYS = [
  "phone",
  "phoneNumber",
  "phone_number",
  "mobile",
  "mobileNumber",
  "msisdn",
  "contactNumber",
  "contact_number",
  "whatsapp",
] as const;

/**
 * Indian mobile number, with or without +91 / 0 prefix and common separators
 * (space or hyphen — never "." or ","). The lookbehind/lookahead exclude a
 * digit or "." immediately outside the match so this can't span into an
 * unrelated adjacent number — e.g. lat/lng coordinates concatenated in a map
 * deep-link URL ("...destination=12.9716,77.5946") must never register as a
 * "raw phone", since nothing gets stripped out of the string before testing.
 */
const RAW_MOBILE_PATTERN = /(?<![\d.])(?:(?:\+|00)?91[-\s]?|0)?[6-9]\d{4}[-\s]?\d{5}(?![\d.])/;

export class RawPhoneLeakError extends Error {
  constructor(
    message: string,
    readonly path: string
  ) {
    super(message);
    this.name = "RawPhoneLeakError";
  }
}

/**
 * Recursively walks any JSON-like value and throws `RawPhoneLeakError` if it
 * finds a forbidden phone field name or a raw mobile number inside a string.
 */
export function assertNoRawCustomerPhone(value: unknown, path = "$"): void {
  if (value == null) return;

  if (typeof value === "string") {
    if (RAW_MOBILE_PATTERN.test(value)) {
      throw new RawPhoneLeakError(`Raw phone-like value leaked to Worker Portal at ${path}`, path);
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, i) => assertNoRawCustomerPhone(item, `${path}[${i}]`));
    return;
  }

  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if ((FORBIDDEN_PHONE_KEYS as readonly string[]).includes(key)) {
        throw new RawPhoneLeakError(
          `Forbidden raw-phone field "${key}" in Worker Portal response at ${path}`,
          `${path}.${key}`
        );
      }
      assertNoRawCustomerPhone(child, `${path}.${key}`);
    }
  }
}
