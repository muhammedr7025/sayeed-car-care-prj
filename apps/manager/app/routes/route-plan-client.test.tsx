import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { RoutePlanClient } from "./route-plan-client";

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
            },
          );
        return () => {};
      });
}

function renderRoutePlan(responder: (path: string, input: unknown) => unknown, zoneIds: string[] = ["zone_koramangala"]) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <RoutePlanClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

describe("RoutePlanClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderRoutePlan(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("shows each worker's clustered job order and total duration, with names resolved from the roster", async () => {
    renderRoutePlan((path) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      if (path === "manager.routePlan") {
        return [{ workerId: "u_worker", jobIds: ["j1", "j2"], totalDurationMinutes: 120 }];
      }
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText(/j1/)).toBeInTheDocument();
    expect(screen.getByText(/j2/)).toBeInTheDocument();
    expect(screen.getByText(/120/)).toBeInTheDocument();
  });

  it("shows an empty state when no jobs are routable today", async () => {
    renderRoutePlan((path) => {
      if (path === "dispatch.zoneRoster") return [];
      if (path === "manager.routePlan") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByText(/no routes/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderRoutePlan((path) => {
      if (path === "dispatch.zoneRoster") return [];
      if (path === "manager.routePlan") throw new Error("PRECONDITION_FAILED: zone has no hub configured");
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load|no hub configured/i);
  });

  it("re-fetches the plan for a chosen date", async () => {
    const dates: unknown[] = [];
    renderRoutePlan((path, input) => {
      if (path === "dispatch.zoneRoster") return [];
      if (path === "manager.routePlan") {
        dates.push(input);
        return [];
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/no routes/i);
    fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "2026-09-01" } });

    await waitFor(() =>
      expect(dates).toContainEqual(expect.objectContaining({ zoneId: "zone_koramangala", date: "2026-09-01" }))
    );
  });
});
