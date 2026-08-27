/**
 * Data-masking contract for the Worker Portal (PRD §13, §9.2; non-negotiable #5).
 *
 * Workers must NEVER receive a raw customer phone number in any API response.
 * They get a `maskedPhone` for display and a `callProxyToken` for click-to-call
 * through a masking proxy. `assertNoRawCustomerPhone` is the runtime guard the
 * Worker Portal API client pipes every response through, and the contract test
 * that fails if a raw phone field is ever present.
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

/** Indian mobile number, with or without +91 / 0 prefix and common separators. */
const RAW_MOBILE_PATTERN = /(?:(?:\+|00)?91[-\s]?|0)?[6-9]\d{4}[-\s]?\d{5}/;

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
    if (RAW_MOBILE_PATTERN.test(value.replace(/[^\d+\s-]/g, ""))) {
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
