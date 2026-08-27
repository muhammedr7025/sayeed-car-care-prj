import type { Context } from "./context";

/** A fully-formed `Context` for router tests. Override only what a test needs. */
export function makeTestContext(overrides: Partial<Context> = {}): Context {
  return {
    principal: null,
    prisma: null,
    otp: null,
    repos: null,
    now: () => 1_700_000_000_000,
    ...overrides,
  };
}
