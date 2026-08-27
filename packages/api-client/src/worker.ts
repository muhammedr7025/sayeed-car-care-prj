import {
  createTRPCClient,
  httpBatchLink,
  TRPCClientError,
  type TRPCLink,
} from "@trpc/client";
import { observable } from "@trpc/server/observable";
import superjson from "superjson";
import type { AppRouter } from "@sayyed/api";
import { assertNoRawCustomerPhone } from "./masking";

// `WorkerJobCard`/`WorkerJobCardCustomer` now live in `@sayyed/types` so
// `@sayyed/api`'s `job.queue` router can share the exact same shape without a
// workspace dependency cycle (api-client depends on api for `AppRouter`).
// Re-exported here so existing imports of `./worker` keep working.
export type { WorkerJobCard, WorkerJobCardCustomer } from "@sayyed/types";

/** Runs the phone-masking contract over a value; returns it unchanged if clean. */
export function guardWorkerPayload<T>(data: T): T {
  assertNoRawCustomerPhone(data);
  return data;
}

/**
 * tRPC link that pipes every successful response through the masking guard
 * before it reaches the caller (non-negotiable #5). Any raw phone number in a
 * Worker Portal API response becomes a `RawPhoneLeakError` instead of leaking.
 */
export function phoneGuardLink(): TRPCLink<AppRouter> {
  return () =>
    ({ op, next }) =>
      observable((observer) => {
        const subscription = next(op).subscribe({
          next(value) {
            try {
              if (value.result && "data" in value.result) {
                guardWorkerPayload(value.result.data);
              }
              observer.next(value);
            } catch (err) {
              observer.error(
                TRPCClientError.from(err instanceof Error ? err : new Error(String(err)))
              );
            }
          },
          error(err) {
            observer.error(err);
          },
          complete() {
            observer.complete();
          },
        });
        return subscription;
      });
}

export interface WorkerApiClientConfig {
  url: string;
  getToken?: () => string | Promise<string>;
}

export function createWorkerApiClient(config: WorkerApiClientConfig) {
  const trpc = createTRPCClient<AppRouter>({
    links: [
      phoneGuardLink(),
      httpBatchLink({
        url: config.url,
        transformer: superjson,
        headers: async () => {
          const token = await config.getToken?.();
          return token ? { authorization: `Bearer ${token}` } : {};
        },
      }),
    ],
  });

  return {
    trpc,
    /** Dial the customer via the masking proxy — token only, never a number. */
    callViaProxy: (callProxyToken: string) => trpc.job.callCustomer.mutate({ callProxyToken }),
  };
}

export type WorkerApiClient = ReturnType<typeof createWorkerApiClient>;
