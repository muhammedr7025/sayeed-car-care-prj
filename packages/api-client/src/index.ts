import { createTRPCClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "@sayyed/api";

export { assertNoRawCustomerPhone, RawPhoneLeakError } from "./masking";
export type { WorkerJobCard, WorkerJobCardCustomer } from "./worker";
export {
  createWorkerApiClient,
  guardWorkerPayload,
  phoneGuardLink,
  type WorkerApiClient,
} from "./worker";

export interface ApiClientConfig {
  url: string;
  getToken?: () => string | Promise<string>;
}

export function createApiClient(config: ApiClientConfig) {
  return createTRPCClient<AppRouter>({
    links: [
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
}

export type ApiClient = ReturnType<typeof createApiClient>;
