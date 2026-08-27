/**
 * Data-masking contract for the Worker Portal (PRD §13, §9.2; non-negotiable #5).
 *
 * The implementation lives in `@sayyed/types` (a dependency-free leaf) so both
 * this client and server-side packages can use the same contract without a
 * workspace dependency cycle. Re-exported here so existing imports of
 * `./masking` keep working.
 */
export { assertNoRawCustomerPhone, RawPhoneLeakError, FORBIDDEN_PHONE_KEYS } from "@sayyed/types";
