"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, type TRPCClient } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "@sayyed/api";
import { TRPCProvider } from "./trpc";

export interface ProvidersProps {
  children: ReactNode;
  /** Test-only override — production always uses the batched HTTP link. */
  client?: TRPCClient<AppRouter>;
}

/** Root client-side providers: TanStack Query + the tRPC context (PRD §7.2). */
export function Providers({ children, client }: ProvidersProps) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  const [trpcClient] = useState(
    () =>
      client ??
      createTRPCClient<AppRouter>({
        links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })],
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
