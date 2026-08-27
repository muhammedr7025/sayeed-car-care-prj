import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../lib/trpc";
import { DashboardClient } from "./dashboard-client";

function mockLink(responder: (path: string, input: unknown) => unknown): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        Promise.resolve()
          .then(() => responder(op.path, op.input))
          .then(
            (data) => {
              observer.next({ result: { type: "data", data } });
              observer.complete();
            },
            (err: unknown) => {
              observer.error(TRPCClientError.from(err instanceof Error ? err : new Error(String(err))));
            }
          );
        return () => {};
      });
}

function renderDashboard(
  responder: (path: string, input: unknown) => unknown,
  session: { user: { id: string; role: "manager"; zoneIds: string[]; phone: string } } | null = {
    user: { id: "u1", role: "manager", zoneIds: ["zone_koramangala"], phone: "+919886100000" },
  }
) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider session={session ? { ...session, expires: "2099-01-01T00:00:00.000Z" } : null}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <DashboardClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}

describe("DashboardClient", () => {
  it("shows a message when the manager has no assigned zone", () => {
    renderDashboard(() => {
      throw new Error("should not be called");
    }, { user: { id: "u1", role: "manager", zoneIds: [], phone: "+919886100000" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("loads and shows the zone snapshot", async () => {
    renderDashboard((path, input) => {
      if (path === "manager.dashboard") {
        expect(input).toMatchObject({ zoneId: "zone_koramangala" });
        return {
          bookingsToday: 12,
          jobsInProgress: 3,
          completedToday: 5,
          pendingToday: 7,
          slaBreaches: 1,
          openEscalations: 0,
        };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText("12")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderDashboard(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load your zone dashboard/i);
  });
});
