"use client";

import { useState, type ReactNode } from "react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, type TRPCClient } from "@trpc/client";
import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import superjson from "superjson";
import type { AppRouter } from "@sayyed/api";
import { TRPCProvider } from "./trpc";

export interface ProvidersProps {
  children: ReactNode;
  /** Test-only override — production always uses the batched HTTP link. */
  client?: TRPCClient<AppRouter>;
  /** Server-resolved Auth.js session (AUTH-3) — the root layout passes
   *  `await auth()` here so the client never has to fetch its own session on
   *  mount. Defaults to `null` (signed out) so tests stay deterministic. */
  session?: Session | null;
}

/** Root client-side providers: session (Auth.js, AUTH-3) + TanStack Query +
 *  the tRPC context (PRD §7.2). */
export function Providers({ children, client, session = null }: ProvidersProps) {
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
    <SessionProvider session={session}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
          {children}
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}
