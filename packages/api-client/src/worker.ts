import {
  createTRPCClient,
  httpBatchLink,
  TRPCClientError,
  type TRPCLink,
} from "@trpc/client";
import { observable } from "@trpc/server/observable";
import superjson from "superjson";
import type { AppRouter } from "@sayyed/api";
import type { JobStatus, VehicleSegment } from "@sayyed/types";
import { assertNoRawCustomerPhone } from "./masking";

/**
 * The customer information a worker is allowed to see on a job card (PRD §9.2).
 * There is intentionally NO `phone` / `phoneNumber` field anywhere in this shape.
 */
export interface WorkerJobCardCustomer {
  /** Partial name per privacy policy, e.g. "Priya S." */
  displayName: string;
  /** Display-only, e.g. "•••• •• 4821" */
  maskedPhone: string;
  /** Opaque token for click-to-call via the masking proxy — never an MSISDN. */
  callProxyToken: string;
}

export interface WorkerJobCard {
  jobId: string;
  status: JobStatus;
  customer: WorkerJobCardCustomer;
  vehicle: {
    segment: VehicleSegment;
    makeModel: string;
    /** e.g. "KA •• •• 1234" */
    plateMasked: string;
  };
  addressLine: string;
  mapDeepLink: string;
  specialInstructions: string[];
}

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
