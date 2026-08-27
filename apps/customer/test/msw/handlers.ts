import type { RequestHandler } from "msw";

/**
 * MSW request handlers for Customer Portal component / integration tests.
 * Add per-feature handlers here, or override for a single test with
 * `server.use(...)`. Started with `onUnhandledRequest: "bypass"` so tests that
 * make no requests are unaffected; switch to `"error"` per feature suite.
 */
export const handlers: RequestHandler[] = [];
