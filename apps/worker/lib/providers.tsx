"use client";

import { useState, type ReactNode } from "react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, type TRPCClient } from "@trpc/client";
import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import superjson from "superjson";
import type { AppRouter } from "@sayyed/api";
import { phoneGuardLink } from "@sayyed/api-client";
import { TRPCProvider } from "./trpc";

export interface ProvidersProps {
  children: ReactNode;
  /** Test-only override — production always uses the batched HTTP link. */
  client?: TRPCClient<AppRouter>;
  /** Server-resolved Auth.js session (WKR-1) — the root layout passes
   *  `await auth()` here so the client never fetches its own session on
   *  mount. Defaults to `null` (signed out) so tests stay deterministic. */
  session?: Session | null;
}

/** Root client-side providers: session (Auth.js, WKR-1) + TanStack Query +
 *  the tRPC context (PRD §7.2). */
export function Providers({ children, client, session = null }: ProvidersProps) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  const [trpcClient] = useState(
    () =>
      client ??
      createTRPCClient<AppRouter>({
        // phoneGuardLink is the non-negotiable #5 backstop: it pipes every
        // response through assertNoRawCustomerPhone before the app ever sees
        // it, in front of the batched HTTP link.
        links: [phoneGuardLink(), httpBatchLink({ url: "/api/trpc", transformer: superjson })],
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
